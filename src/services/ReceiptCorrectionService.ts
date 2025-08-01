import { EntityManager } from '@mikro-orm/core';
import { Receipt } from '../models/Receipt';
import { ExtractedReceiptFields } from './OCRService';
import { ReceiptValidationService, ValidationSuggestion } from './ReceiptValidationService';
import { AuditLogService } from './AuditLogService';

export interface CorrectionSuggestion {
  id: string;
  field: string;
  currentValue: any;
  suggestedValue: any;
  confidence: number;
  reason: string;
  source: 'PATTERN_MATCHING' | 'HISTORICAL_DATA' | 'BUSINESS_RULES' | 'ML_MODEL' | 'USER_FEEDBACK';
  metadata?: Record<string, any>;
}

export interface CorrectionSession {
  id: string;
  receiptId: string;
  organizationId: string;
  userId: string;
  startedAt: Date;
  completedAt?: Date;
  status: 'ACTIVE' | 'COMPLETED' | 'ABANDONED';
  originalFields: ExtractedReceiptFields;
  currentFields: ExtractedReceiptFields;
  appliedCorrections: CorrectionRecord[];
  suggestions: CorrectionSuggestion[];
}

export interface CorrectionRecord {
  id: string;
  field: string;
  originalValue: any;
  correctedValue: any;
  correctionType: 'MANUAL' | 'SUGGESTED' | 'AUTO';
  appliedAt: Date;
  appliedBy: string;
  confidence: number;
  reason?: string;
}

export interface CorrectionTemplate {
  id: string;
  name: string;
  description: string;
  organizationId: string;
  merchantPattern?: string;
  fieldMappings: Array<{
    field: string;
    pattern: string;
    replacement: string;
    confidence: number;
  }>;
  isActive: boolean;
  usageCount: number;
  successRate: number;
}

export interface SmartCorrectionResult {
  suggestions: CorrectionSuggestion[];
  autoCorrections: Partial<ExtractedReceiptFields>;
  confidence: number;
  processingTime: number;
}

export class ReceiptCorrectionService {
  private validationService: ReceiptValidationService;
  private auditLogService: AuditLogService;
  private activeSessions: Map<string, CorrectionSession> = new Map();
  private correctionTemplates: CorrectionTemplate[] = [];

  constructor(private em: EntityManager) {
    this.validationService = new ReceiptValidationService(em);
    this.auditLogService = new AuditLogService(em);
    this.initializeCorrectionTemplates();
  }

  async startCorrectionSession(
    receiptId: string,
    organizationId: string,
    userId: string
  ): Promise<CorrectionSession> {
    const receipt = await this.em.findOne(Receipt, {
      id: receiptId,
      organizationId
    });

    if (!receipt) {
      throw new Error('Receipt not found');
    }

    const originalFields = receipt.ocrData?.extractedFields || {};
    
    // Generate smart suggestions
    const smartCorrections = await this.generateSmartCorrections(
      originalFields,
      receipt,
      organizationId
    );

    const session: CorrectionSession = {
      id: this.generateId(),
      receiptId,
      organizationId,
      userId,
      startedAt: new Date(),
      status: 'ACTIVE',
      originalFields,
      currentFields: { ...originalFields },
      appliedCorrections: [],
      suggestions: smartCorrections.suggestions
    };

    this.activeSessions.set(session.id, session);

    // Log session start
    await this.auditLogService.logAction({
      organizationId,
      userId,
      userEmail: '',
      action: 'CORRECTION_SESSION_STARTED',
      resource: 'RECEIPT',
      resourceId: receiptId,
      details: {
        sessionId: session.id,
        suggestionCount: smartCorrections.suggestions.length,
        autoCorrectionsCount: Object.keys(smartCorrections.autoCorrections).length
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return session;
  }

  async applyCorrectionSuggestion(
    sessionId: string,
    suggestionId: string,
    userId: string
  ): Promise<CorrectionSession> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new Error('Correction session not found');
    }

    const suggestion = session.suggestions.find(s => s.id === suggestionId);
    if (!suggestion) {
      throw new Error('Suggestion not found');
    }

    // Apply the correction
    const correctionRecord: CorrectionRecord = {
      id: this.generateId(),
      field: suggestion.field,
      originalValue: suggestion.currentValue,
      correctedValue: suggestion.suggestedValue,
      correctionType: 'SUGGESTED',
      appliedAt: new Date(),
      appliedBy: userId,
      confidence: suggestion.confidence,
      reason: suggestion.reason
    };

    session.appliedCorrections.push(correctionRecord);
    session.currentFields[suggestion.field as keyof ExtractedReceiptFields] = suggestion.suggestedValue;

    // Remove applied suggestion
    session.suggestions = session.suggestions.filter(s => s.id !== suggestionId);

    // Log correction application
    await this.auditLogService.logAction({
      organizationId: session.organizationId,
      userId,
      userEmail: '',
      action: 'CORRECTION_APPLIED',
      resource: 'RECEIPT',
      resourceId: session.receiptId,
      details: {
        sessionId,
        field: suggestion.field,
        originalValue: suggestion.currentValue,
        correctedValue: suggestion.suggestedValue,
        source: suggestion.source,
        confidence: suggestion.confidence
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return session;
  }

  async applyManualCorrection(
    sessionId: string,
    field: string,
    correctedValue: any,
    userId: string,
    reason?: string
  ): Promise<CorrectionSession> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new Error('Correction session not found');
    }

    const originalValue = session.currentFields[field as keyof ExtractedReceiptFields];

    const correctionRecord: CorrectionRecord = {
      id: this.generateId(),
      field,
      originalValue,
      correctedValue,
      correctionType: 'MANUAL',
      appliedAt: new Date(),
      appliedBy: userId,
      confidence: 100, // Manual corrections have 100% confidence
      reason
    };

    session.appliedCorrections.push(correctionRecord);
    session.currentFields[field as keyof ExtractedReceiptFields] = correctedValue;

    // Remove any suggestions for this field
    session.suggestions = session.suggestions.filter(s => s.field !== field);

    // Generate new suggestions based on the manual correction
    const newSuggestions = await this.generateRelatedSuggestions(
      field,
      correctedValue,
      session.currentFields,
      session.organizationId
    );
    session.suggestions.push(...newSuggestions);

    // Log manual correction
    await this.auditLogService.logAction({
      organizationId: session.organizationId,
      userId,
      userEmail: '',
      action: 'MANUAL_CORRECTION_APPLIED',
      resource: 'RECEIPT',
      resourceId: session.receiptId,
      details: {
        sessionId,
        field,
        originalValue,
        correctedValue,
        reason
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return session;
  }

  async completeCorrectionSession(
    sessionId: string,
    userId: string
  ): Promise<Receipt> {
    const session = this.activeSessions.get(sessionId);
    if (!session) {
      throw new Error('Correction session not found');
    }

    // Get the receipt
    const receipt = await this.em.findOne(Receipt, {
      id: session.receiptId,
      organizationId: session.organizationId
    });

    if (!receipt) {
      throw new Error('Receipt not found');
    }

    // Apply all corrections to the receipt
    if (receipt.ocrData) {
      receipt.ocrData.extractedFields = session.currentFields;
      receipt.ocrData.confidence = this.calculateUpdatedConfidence(
        session.originalFields,
        session.currentFields,
        session.appliedCorrections
      );
    }

    // Add correction history to receipt
    if (!receipt.customFields) {
      receipt.customFields = {};
    }
    receipt.customFields.correctionSession = {
      sessionId,
      completedAt: new Date(),
      correctionsApplied: session.appliedCorrections.length,
      correctionTypes: this.getCorrectionTypeSummary(session.appliedCorrections)
    };

    receipt.updatedAt = new Date();
    await this.em.persistAndFlush(receipt);

    // Update session status
    session.status = 'COMPLETED';
    session.completedAt = new Date();

    // Learn from corrections for future suggestions
    await this.learnFromCorrections(session);

    // Clean up session after delay
    setTimeout(() => {
      this.activeSessions.delete(sessionId);
    }, 60 * 60 * 1000); // Keep for 1 hour

    // Log session completion
    await this.auditLogService.logAction({
      organizationId: session.organizationId,
      userId,
      userEmail: '',
      action: 'CORRECTION_SESSION_COMPLETED',
      resource: 'RECEIPT',
      resourceId: session.receiptId,
      details: {
        sessionId,
        correctionsApplied: session.appliedCorrections.length,
        sessionDuration: session.completedAt.getTime() - session.startedAt.getTime(),
        finalConfidence: receipt.ocrData?.confidence
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return receipt;
  }

  async getCorrectionSession(sessionId: string): Promise<CorrectionSession | null> {
    return this.activeSessions.get(sessionId) || null;
  }

  async generateSmartCorrections(
    fields: ExtractedReceiptFields,
    receipt: Receipt,
    organizationId: string
  ): Promise<SmartCorrectionResult> {
    const startTime = Date.now();
    const suggestions: CorrectionSuggestion[] = [];
    const autoCorrections: Partial<ExtractedReceiptFields> = {};

    // 1. Pattern-based corrections
    const patternSuggestions = await this.generatePatternBasedSuggestions(fields, organizationId);
    suggestions.push(...patternSuggestions);

    // 2. Historical data corrections
    const historicalSuggestions = await this.generateHistoricalSuggestions(fields, organizationId);
    suggestions.push(...historicalSuggestions);

    // 3. Business rule corrections
    const businessRuleSuggestions = this.generateBusinessRuleSuggestions(fields);
    suggestions.push(...businessRuleSuggestions);

    // 4. Template-based corrections
    const templateSuggestions = await this.generateTemplateSuggestions(fields, organizationId);
    suggestions.push(...templateSuggestions);

    // 5. Auto-corrections for high-confidence suggestions
    suggestions.forEach(suggestion => {
      if (suggestion.confidence >= 95 && this.isAutoCorrectible(suggestion.field)) {
        autoCorrections[suggestion.field as keyof ExtractedReceiptFields] = suggestion.suggestedValue;
      }
    });

    const processingTime = Date.now() - startTime;
    const confidence = suggestions.length > 0 
      ? suggestions.reduce((sum, s) => sum + s.confidence, 0) / suggestions.length 
      : 0;

    return {
      suggestions: suggestions.sort((a, b) => b.confidence - a.confidence),
      autoCorrections,
      confidence,
      processingTime
    };
  }

  private async generatePatternBasedSuggestions(
    fields: ExtractedReceiptFields,
    organizationId: string
  ): Promise<CorrectionSuggestion[]> {
    const suggestions: CorrectionSuggestion[] = [];

    // Merchant name patterns
    if (fields.merchantName) {
      const cleanedName = this.cleanMerchantName(fields.merchantName);
      if (cleanedName !== fields.merchantName) {
        suggestions.push({
          id: this.generateId(),
          field: 'merchantName',
          currentValue: fields.merchantName,
          suggestedValue: cleanedName,
          confidence: 85,
          reason: 'Cleaned up merchant name formatting',
          source: 'PATTERN_MATCHING'
        });
      }
    }

    // Amount formatting
    if (fields.totalAmount && typeof fields.totalAmount === 'string') {
      const numericAmount = this.parseAmount(fields.totalAmount as any);
      if (numericAmount !== null && numericAmount !== fields.totalAmount) {
        suggestions.push({
          id: this.generateId(),
          field: 'totalAmount',
          currentValue: fields.totalAmount,
          suggestedValue: numericAmount,
          confidence: 90,
          reason: 'Converted amount to numeric format',
          source: 'PATTERN_MATCHING'
        });
      }
    }

    // Date formatting
    if (fields.date && typeof fields.date === 'string') {
      const parsedDate = this.parseDate(fields.date as any);
      if (parsedDate && parsedDate !== fields.date) {
        suggestions.push({
          id: this.generateId(),
          field: 'date',
          currentValue: fields.date,
          suggestedValue: parsedDate,
          confidence: 88,
          reason: 'Standardized date format',
          source: 'PATTERN_MATCHING'
        });
      }
    }

    return suggestions;
  }

  private async generateHistoricalSuggestions(
    fields: ExtractedReceiptFields,
    organizationId: string
  ): Promise<CorrectionSuggestion[]> {
    const suggestions: CorrectionSuggestion[] = [];

    // In a real implementation, this would query historical data
    // For now, return mock suggestions based on common patterns

    if (fields.merchantName) {
      const commonMerchants = await this.getCommonMerchants(organizationId);
      const similarMerchant = this.findSimilarMerchant(fields.merchantName, commonMerchants);
      
      if (similarMerchant && similarMerchant.name !== fields.merchantName) {
        suggestions.push({
          id: this.generateId(),
          field: 'merchantName',
          currentValue: fields.merchantName,
          suggestedValue: similarMerchant.name,
          confidence: similarMerchant.confidence,
          reason: `Similar to frequently used merchant "${similarMerchant.name}"`,
          source: 'HISTORICAL_DATA',
          metadata: { usageCount: similarMerchant.usageCount }
        });
      }
    }

    return suggestions;
  }

  private generateBusinessRuleSuggestions(fields: ExtractedReceiptFields): CorrectionSuggestion[] {
    const suggestions: CorrectionSuggestion[] = [];

    // Currency defaulting
    if (!fields.currency) {
      suggestions.push({
        id: this.generateId(),
        field: 'currency',
        currentValue: null,
        suggestedValue: 'USD',
        confidence: 80,
        reason: 'Default currency for organization',
        source: 'BUSINESS_RULES'
      });
    }

    // Tax calculation suggestions
    if (fields.amount && fields.totalAmount && !fields.taxAmount) {
      const estimatedTax = fields.totalAmount - fields.amount - (fields.tipAmount || 0);
      if (estimatedTax > 0 && estimatedTax < fields.amount * 0.15) {
        suggestions.push({
          id: this.generateId(),
          field: 'taxAmount',
          currentValue: null,
          suggestedValue: Math.round(estimatedTax * 100) / 100,
          confidence: 75,
          reason: 'Calculated from total minus subtotal and tip',
          source: 'BUSINESS_RULES'
        });
      }
    }

    return suggestions;
  }

  private async generateTemplateSuggestions(
    fields: ExtractedReceiptFields,
    organizationId: string
  ): Promise<CorrectionSuggestion[]> {
    const suggestions: CorrectionSuggestion[] = [];

    // Find applicable templates
    const applicableTemplates = this.correctionTemplates.filter(template => 
      template.organizationId === organizationId &&
      template.isActive &&
      this.isTemplateApplicable(template, fields)
    );

    for (const template of applicableTemplates) {
      for (const mapping of template.fieldMappings) {
        const currentValue = fields[mapping.field as keyof ExtractedReceiptFields];
        if (currentValue && this.matchesPattern(currentValue, mapping.pattern)) {
          const suggestedValue = this.applyReplacement(currentValue, mapping.pattern, mapping.replacement);
          
          suggestions.push({
            id: this.generateId(),
            field: mapping.field,
            currentValue,
            suggestedValue,
            confidence: mapping.confidence * (template.successRate / 100),
            reason: `Applied correction template: ${template.name}`,
            source: 'PATTERN_MATCHING',
            metadata: { templateId: template.id, templateName: template.name }
          });
        }
      }
    }

    return suggestions;
  }

  private async generateRelatedSuggestions(
    correctedField: string,
    correctedValue: any,
    currentFields: ExtractedReceiptFields,
    organizationId: string
  ): Promise<CorrectionSuggestion[]> {
    const suggestions: CorrectionSuggestion[] = [];

    // Generate suggestions based on the corrected field
    switch (correctedField) {
      case 'merchantName':
        // Suggest merchant address if we have it in our database
        const merchantInfo = await this.getMerchantInfo(correctedValue, organizationId);
        if (merchantInfo && merchantInfo.address && !currentFields.merchantAddress) {
          suggestions.push({
            id: this.generateId(),
            field: 'merchantAddress',
            currentValue: null,
            suggestedValue: merchantInfo.address,
            confidence: 85,
            reason: `Known address for ${correctedValue}`,
            source: 'HISTORICAL_DATA'
          });
        }
        break;

      case 'totalAmount':
        // Recalculate tax if we have subtotal
        if (currentFields.amount && !currentFields.taxAmount) {
          const estimatedTax = correctedValue - currentFields.amount - (currentFields.tipAmount || 0);
          if (estimatedTax > 0) {
            suggestions.push({
              id: this.generateId(),
              field: 'taxAmount',
              currentValue: null,
              suggestedValue: Math.round(estimatedTax * 100) / 100,
              confidence: 80,
              reason: 'Recalculated based on corrected total amount',
              source: 'BUSINESS_RULES'
            });
          }
        }
        break;
    }

    return suggestions;
  }

  private async learnFromCorrections(session: CorrectionSession): Promise<void> {
    // Learn patterns from manual corrections to improve future suggestions
    for (const correction of session.appliedCorrections) {
      if (correction.correctionType === 'MANUAL') {
        await this.updateCorrectionPatterns(
          correction.field,
          correction.originalValue,
          correction.correctedValue,
          session.organizationId
        );
      }
    }

    // Update template success rates
    for (const correction of session.appliedCorrections) {
      if (correction.correctionType === 'SUGGESTED') {
        // Find the template that generated this suggestion and update its success rate
        // This would be implemented in a production system
      }
    }
  }

  private async updateCorrectionPatterns(
    field: string,
    originalValue: any,
    correctedValue: any,
    organizationId: string
  ): Promise<void> {
    // In a production system, this would update ML models or pattern databases
    console.log(`Learning correction pattern: ${field} ${originalValue} -> ${correctedValue}`);
  }

  private calculateUpdatedConfidence(
    originalFields: ExtractedReceiptFields,
    correctedFields: ExtractedReceiptFields,
    corrections: CorrectionRecord[]
  ): number {
    const baseConfidence = originalFields.confidence?.overall || 0;
    const correctionBonus = corrections.length * 5; // 5% bonus per correction
    const manualCorrectionBonus = corrections.filter(c => c.correctionType === 'MANUAL').length * 10;
    
    return Math.min(100, baseConfidence + correctionBonus + manualCorrectionBonus);
  }

  private getCorrectionTypeSummary(corrections: CorrectionRecord[]): Record<string, number> {
    return corrections.reduce((summary, correction) => {
      summary[correction.correctionType] = (summary[correction.correctionType] || 0) + 1;
      return summary;
    }, {} as Record<string, number>);
  }

  private cleanMerchantName(name: string): string {
    return name
      .replace(/[^\w\s&'-]/g, '') // Remove special characters except &, ', -
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim()
      .replace(/\b\w/g, l => l.toUpperCase()); // Title case
  }

  private parseAmount(amountStr: string): number | null {
    if (typeof amountStr === 'number') return amountStr;
    
    const cleaned = amountStr.toString().replace(/[$,\s]/g, '');
    const amount = parseFloat(cleaned);
    return isNaN(amount) ? null : amount;
  }

  private parseDate(dateStr: string): Date | null {
    if (dateStr instanceof Date) return dateStr;
    
    const parsed = new Date(dateStr);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  private async getCommonMerchants(organizationId: string): Promise<Array<{ name: string; usageCount: number }>> {
    // Mock data - in production, this would query the database
    return [
      { name: 'Starbucks', usageCount: 45 },
      { name: 'McDonald\'s', usageCount: 32 },
      { name: 'Subway', usageCount: 28 },
      { name: 'Walmart', usageCount: 25 }
    ];
  }

  private findSimilarMerchant(
    merchantName: string,
    commonMerchants: Array<{ name: string; usageCount: number }>
  ): { name: string; confidence: number; usageCount: number } | null {
    // Simple similarity matching - in production, use more sophisticated algorithms
    const threshold = 0.7;
    
    for (const merchant of commonMerchants) {
      const similarity = this.calculateStringSimilarity(merchantName.toLowerCase(), merchant.name.toLowerCase());
      if (similarity >= threshold) {
        return {
          name: merchant.name,
          confidence: Math.round(similarity * 100),
          usageCount: merchant.usageCount
        };
      }
    }
    
    return null;
  }

  private calculateStringSimilarity(str1: string, str2: string): number {
    // Simple Levenshtein distance-based similarity
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;
    
    if (longer.length === 0) return 1.0;
    
    const distance = this.levenshteinDistance(longer, shorter);
    return (longer.length - distance) / longer.length;
  }

  private levenshteinDistance(str1: string, str2: string): number {
    const matrix = [];
    
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }
    
    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    
    return matrix[str2.length][str1.length];
  }

  private async getMerchantInfo(merchantName: string, organizationId: string): Promise<{ address?: string } | null> {
    // Mock data - in production, this would query a merchant database
    const merchantDatabase: Record<string, { address: string }> = {
      'Starbucks': { address: '123 Coffee St, Seattle, WA' },
      'McDonald\'s': { address: '456 Fast Food Ave, Chicago, IL' }
    };
    
    return merchantDatabase[merchantName] || null;
  }

  private isTemplateApplicable(template: CorrectionTemplate, fields: ExtractedReceiptFields): boolean {
    if (!template.merchantPattern) return true;
    
    return fields.merchantName ? 
      this.matchesPattern(fields.merchantName, template.merchantPattern) : 
      false;
  }

  private matchesPattern(value: any, pattern: string): boolean {
    try {
      const regex = new RegExp(pattern, 'i');
      return regex.test(value.toString());
    } catch {
      return false;
    }
  }

  private applyReplacement(value: any, pattern: string, replacement: string): any {
    try {
      const regex = new RegExp(pattern, 'gi');
      return value.toString().replace(regex, replacement);
    } catch {
      return value;
    }
  }

  private isAutoCorrectible(field: string): boolean {
    const autoCorrectibleFields = ['currency', 'merchantName', 'date'];
    return autoCorrectibleFields.includes(field);
  }

  private initializeCorrectionTemplates(): void {
    // Initialize with some common correction templates
    this.correctionTemplates = [
      {
        id: 'starbucks_cleanup',
        name: 'Starbucks Name Cleanup',
        description: 'Clean up Starbucks merchant name variations',
        organizationId: 'all',
        merchantPattern: 'starbucks|sbux|star bucks',
        fieldMappings: [
          {
            field: 'merchantName',
            pattern: '.*starbucks.*|.*sbux.*|.*star bucks.*',
            replacement: 'Starbucks',
            confidence: 95
          }
        ],
        isActive: true,
        usageCount: 0,
        successRate: 95
      }
    ];
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
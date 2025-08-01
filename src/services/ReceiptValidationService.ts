import { EntityManager } from '@mikro-orm/core';
import { Receipt } from '../models/Receipt';
import { ExtractedReceiptFields } from './OCRService';
import { AuditLogService } from './AuditLogService';
import * as crypto from 'crypto';

export interface ValidationRule {
  id: string;
  name: string;
  description: string;
  type: 'REQUIRED_FIELD' | 'FORMAT_VALIDATION' | 'RANGE_VALIDATION' | 'CROSS_FIELD_VALIDATION' | 'BUSINESS_LOGIC';
  severity: 'ERROR' | 'WARNING' | 'INFO';
  field?: string;
  condition: string;
  errorMessage: string;
  autoCorrect?: boolean;
  correctionLogic?: string;
}

export interface ValidationResult {
  isValid: boolean;
  score: number; // 0-100
  errors: ValidationError[];
  warnings: ValidationWarning[];
  suggestions: ValidationSuggestion[];
  correctedFields?: Partial<ExtractedReceiptFields>;
  confidence: number;
}

export interface ValidationError {
  id: string;
  rule: string;
  field: string;
  message: string;
  severity: 'ERROR' | 'WARNING' | 'INFO';
  currentValue: any;
  expectedValue?: any;
  autoCorrectible: boolean;
  correctionSuggestion?: any;
}

export interface ValidationWarning {
  id: string;
  rule: string;
  field: string;
  message: string;
  currentValue: any;
  suggestion?: string;
}

export interface ValidationSuggestion {
  id: string;
  field: string;
  currentValue: any;
  suggestedValue: any;
  confidence: number;
  reason: string;
  source: 'OCR_CORRECTION' | 'BUSINESS_RULES' | 'HISTORICAL_DATA' | 'PATTERN_MATCHING';
}

export interface DuplicateDetectionResult {
  isDuplicate: boolean;
  confidence: number;
  duplicateReceiptIds: string[];
  matchingFields: string[];
  similarityScore: number;
  detectionMethod: 'EXACT_MATCH' | 'FUZZY_MATCH' | 'HASH_MATCH' | 'CONTENT_SIMILARITY';
  recommendations: string[];
}

export class ReceiptValidationService {
  private auditLogService: AuditLogService;
  private validationRules: ValidationRule[] = [];

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.initializeValidationRules();
  }

  async validateReceiptData(
    receipt: Receipt,
    extractedFields: ExtractedReceiptFields,
    organizationId: string
  ): Promise<ValidationResult> {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const suggestions: ValidationSuggestion[] = [];
    const correctedFields: Partial<ExtractedReceiptFields> = {};

    let totalScore = 100;
    let confidence = extractedFields.confidence?.overall || 0;

    // Apply validation rules
    for (const rule of this.validationRules) {
      const ruleResult = await this.applyValidationRule(rule, extractedFields, receipt);
      
      if (ruleResult.error) {
        errors.push(ruleResult.error);
        totalScore -= this.getScoreDeduction(rule.severity);
      }
      
      if (ruleResult.warning) {
        warnings.push(ruleResult.warning);
        totalScore -= this.getScoreDeduction('WARNING') / 2;
      }
      
      if (ruleResult.suggestion) {
        suggestions.push(ruleResult.suggestion);
      }
      
      if (ruleResult.correction) {
        Object.assign(correctedFields, ruleResult.correction);
      }
    }

    // Apply business logic validations
    const businessValidation = await this.validateBusinessLogic(extractedFields, organizationId);
    errors.push(...businessValidation.errors);
    warnings.push(...businessValidation.warnings);
    suggestions.push(...businessValidation.suggestions);

    // Apply format validations
    const formatValidation = this.validateFieldFormats(extractedFields);
    errors.push(...formatValidation.errors);
    warnings.push(...formatValidation.warnings);
    suggestions.push(...formatValidation.suggestions);

    // Apply cross-field validations
    const crossFieldValidation = this.validateCrossFieldConsistency(extractedFields);
    errors.push(...crossFieldValidation.errors);
    warnings.push(...crossFieldValidation.warnings);

    // Calculate final score
    const finalScore = Math.max(0, Math.min(100, totalScore));
    const isValid = errors.length === 0;

    // Log validation results
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'RECEIPT_VALIDATION_COMPLETED',
      resource: 'RECEIPT',
      resourceId: receipt.id,
      details: {
        validationScore: finalScore,
        isValid,
        errorCount: errors.length,
        warningCount: warnings.length,
        suggestionCount: suggestions.length,
        correctedFieldCount: Object.keys(correctedFields).length,
        confidence
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: isValid ? 'LOW' : 'MEDIUM',
      category: 'DATA_VALIDATION',
      success: true
    });

    return {
      isValid,
      score: finalScore,
      errors,
      warnings,
      suggestions,
      correctedFields: Object.keys(correctedFields).length > 0 ? correctedFields : undefined,
      confidence
    };
  }

  async detectDuplicateReceipts(
    receipt: Receipt,
    extractedFields: ExtractedReceiptFields,
    organizationId: string
  ): Promise<DuplicateDetectionResult> {
    const duplicateReceiptIds: string[] = [];
    const matchingFields: string[] = [];
    let maxSimilarity = 0;
    let detectionMethod: DuplicateDetectionResult['detectionMethod'] = 'EXACT_MATCH';

    // Method 1: Exact field matching
    const exactMatches = await this.findExactMatches(extractedFields, organizationId, receipt.id);
    if (exactMatches.length > 0) {
      duplicateReceiptIds.push(...exactMatches.map(m => m.receiptId));
      matchingFields.push(...exactMatches.flatMap(m => m.matchingFields));
      maxSimilarity = 100;
      detectionMethod = 'EXACT_MATCH';
    }

    // Method 2: Fuzzy matching
    if (duplicateReceiptIds.length === 0) {
      const fuzzyMatches = await this.findFuzzyMatches(extractedFields, organizationId, receipt.id);
      if (fuzzyMatches.length > 0) {
        const bestMatch = fuzzyMatches[0];
        duplicateReceiptIds.push(bestMatch.receiptId);
        matchingFields.push(...bestMatch.matchingFields);
        maxSimilarity = bestMatch.similarity;
        detectionMethod = 'FUZZY_MATCH';
      }
    }

    // Method 3: Image hash comparison
    if (duplicateReceiptIds.length === 0 && receipt.filePath) {
      const hashMatches = await this.findHashMatches(receipt, organizationId);
      if (hashMatches.length > 0) {
        duplicateReceiptIds.push(...hashMatches.map(m => m.receiptId));
        maxSimilarity = hashMatches[0].similarity;
        detectionMethod = 'HASH_MATCH';
      }
    }

    // Method 4: Content similarity
    if (duplicateReceiptIds.length === 0) {
      const contentMatches = await this.findContentSimilarity(extractedFields, organizationId, receipt.id);
      if (contentMatches.length > 0) {
        const bestMatch = contentMatches[0];
        duplicateReceiptIds.push(bestMatch.receiptId);
        maxSimilarity = bestMatch.similarity;
        detectionMethod = 'CONTENT_SIMILARITY';
      }
    }

    const isDuplicate = duplicateReceiptIds.length > 0 && maxSimilarity > 80;
    const confidence = maxSimilarity;

    // Generate recommendations
    const recommendations: string[] = [];
    if (isDuplicate) {
      recommendations.push('This receipt appears to be a duplicate. Please verify before processing.');
      if (detectionMethod === 'EXACT_MATCH') {
        recommendations.push('Exact match found on key fields (amount, date, merchant).');
      } else if (detectionMethod === 'FUZZY_MATCH') {
        recommendations.push('Similar receipt found with minor differences in extracted data.');
      } else if (detectionMethod === 'HASH_MATCH') {
        recommendations.push('Identical or very similar image detected.');
      }
    }

    // Log duplicate detection
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'DUPLICATE_DETECTION_COMPLETED',
      resource: 'RECEIPT',
      resourceId: receipt.id,
      details: {
        isDuplicate,
        confidence,
        duplicateCount: duplicateReceiptIds.length,
        detectionMethod,
        similarityScore: maxSimilarity,
        matchingFields
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: isDuplicate ? 'HIGH' : 'LOW',
      category: 'DATA_VALIDATION',
      success: true
    });

    return {
      isDuplicate,
      confidence,
      duplicateReceiptIds: [...new Set(duplicateReceiptIds)], // Remove duplicates
      matchingFields: [...new Set(matchingFields)],
      similarityScore: maxSimilarity,
      detectionMethod,
      recommendations
    };
  }

  async correctReceiptData(
    receipt: Receipt,
    corrections: Partial<ExtractedReceiptFields>,
    correctedBy: string,
    organizationId: string
  ): Promise<Receipt> {
    const originalData = receipt.ocrData?.extractedFields || {};
    const correctionLog = {
      timestamp: new Date(),
      correctedBy,
      originalFields: { ...originalData },
      corrections,
      reason: 'MANUAL_CORRECTION'
    };

    // Apply corrections
    const updatedFields = { ...originalData, ...corrections };
    
    // Update receipt OCR data
    if (receipt.ocrData) {
      receipt.ocrData.extractedFields = updatedFields;
      receipt.ocrData.confidence = this.recalculateConfidence(updatedFields, corrections);
    }

    // Add correction to history
    if (!receipt.customFields) {
      receipt.customFields = {};
    }
    if (!receipt.customFields.correctionHistory) {
      receipt.customFields.correctionHistory = [];
    }
    receipt.customFields.correctionHistory.push(correctionLog);

    receipt.updatedAt = new Date();
    await this.em.persistAndFlush(receipt);

    // Log correction
    await this.auditLogService.logAction({
      organizationId,
      userId: correctedBy,
      userEmail: '',
      action: 'RECEIPT_DATA_CORRECTED',
      resource: 'RECEIPT',
      resourceId: receipt.id,
      details: {
        correctedFields: Object.keys(corrections),
        corrections,
        originalData: originalData
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return receipt;
  }

  async getValidationRules(organizationId: string): Promise<ValidationRule[]> {
    // In a real implementation, this would fetch organization-specific rules
    return this.validationRules.filter(rule => 
      rule.type !== 'BUSINESS_LOGIC' || this.isRuleApplicable(rule, organizationId)
    );
  }

  async createValidationRule(
    rule: Omit<ValidationRule, 'id'>,
    organizationId: string,
    createdBy: string
  ): Promise<ValidationRule> {
    const newRule: ValidationRule = {
      ...rule,
      id: this.generateId()
    };

    // In a real implementation, this would save to database
    this.validationRules.push(newRule);

    await this.auditLogService.logAction({
      organizationId,
      userId: createdBy,
      userEmail: '',
      action: 'VALIDATION_RULE_CREATED',
      resource: 'VALIDATION_RULE',
      resourceId: newRule.id,
      details: {
        ruleName: newRule.name,
        ruleType: newRule.type,
        severity: newRule.severity,
        field: newRule.field
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'CONFIGURATION',
      success: true
    });

    return newRule;
  }

  private initializeValidationRules(): void {
    this.validationRules = [
      {
        id: 'required_amount',
        name: 'Amount Required',
        description: 'Total amount must be present and valid',
        type: 'REQUIRED_FIELD',
        severity: 'ERROR',
        field: 'totalAmount',
        condition: 'totalAmount != null && totalAmount > 0',
        errorMessage: 'Total amount is required and must be greater than zero',
        autoCorrect: false
      },
      {
        id: 'required_merchant',
        name: 'Merchant Name Required',
        description: 'Merchant name must be present',
        type: 'REQUIRED_FIELD',
        severity: 'ERROR',
        field: 'merchantName',
        condition: 'merchantName != null && merchantName.length > 0',
        errorMessage: 'Merchant name is required',
        autoCorrect: false
      },
      {
        id: 'valid_date',
        name: 'Valid Date',
        description: 'Receipt date must be valid and not in the future',
        type: 'FORMAT_VALIDATION',
        severity: 'ERROR',
        field: 'date',
        condition: 'date != null && date <= today && date >= oneYearAgo',
        errorMessage: 'Receipt date must be valid and not in the future',
        autoCorrect: true,
        correctionLogic: 'If date is in future, set to today'
      },
      {
        id: 'amount_format',
        name: 'Amount Format',
        description: 'Amount must be a valid positive number',
        type: 'FORMAT_VALIDATION',
        severity: 'ERROR',
        field: 'totalAmount',
        condition: 'totalAmount > 0 && totalAmount < 100000',
        errorMessage: 'Amount must be a positive number less than $100,000',
        autoCorrect: false
      },
      {
        id: 'tax_calculation',
        name: 'Tax Calculation',
        description: 'Tax amount should be reasonable compared to subtotal',
        type: 'CROSS_FIELD_VALIDATION',
        severity: 'WARNING',
        condition: 'taxAmount <= amount * 0.15',
        errorMessage: 'Tax amount seems unusually high (>15% of subtotal)',
        autoCorrect: false
      },
      {
        id: 'total_calculation',
        name: 'Total Calculation',
        description: 'Total should equal subtotal + tax + tip',
        type: 'CROSS_FIELD_VALIDATION',
        severity: 'WARNING',
        condition: 'Math.abs(totalAmount - (amount + taxAmount + tipAmount)) <= 0.02',
        errorMessage: 'Total amount does not match sum of subtotal, tax, and tip',
        autoCorrect: true,
        correctionLogic: 'Recalculate total from components'
      },
      {
        id: 'reasonable_tip',
        name: 'Reasonable Tip',
        description: 'Tip amount should be reasonable',
        type: 'BUSINESS_LOGIC',
        severity: 'INFO',
        field: 'tipAmount',
        condition: 'tipAmount <= amount * 0.30',
        errorMessage: 'Tip amount seems unusually high (>30% of subtotal)',
        autoCorrect: false
      }
    ];
  }

  private async applyValidationRule(
    rule: ValidationRule,
    fields: ExtractedReceiptFields,
    receipt: Receipt
  ): Promise<{
    error?: ValidationError;
    warning?: ValidationWarning;
    suggestion?: ValidationSuggestion;
    correction?: Partial<ExtractedReceiptFields>;
  }> {
    const result: any = {};

    try {
      const isValid = this.evaluateCondition(rule.condition, fields);
      
      if (!isValid) {
        const errorOrWarning = {
          id: this.generateId(),
          rule: rule.id,
          field: rule.field || 'unknown',
          message: rule.errorMessage,
          currentValue: rule.field ? fields[rule.field as keyof ExtractedReceiptFields] : null,
          autoCorrectible: rule.autoCorrect || false
        };

        if (rule.severity === 'ERROR') {
          result.error = {
            ...errorOrWarning,
            severity: 'ERROR' as const,
            correctionSuggestion: rule.autoCorrect ? this.generateCorrection(rule, fields) : undefined
          };
        } else {
          result.warning = {
            ...errorOrWarning,
            suggestion: rule.correctionLogic
          };
        }

        // Apply auto-correction if enabled
        if (rule.autoCorrect && rule.correctionLogic) {
          result.correction = this.applyAutoCorrection(rule, fields);
        }
      }
    } catch (error) {
      console.error(`Error applying validation rule ${rule.id}:`, error);
    }

    return result;
  }

  private evaluateCondition(condition: string, fields: ExtractedReceiptFields): boolean {
    try {
      // Create a safe evaluation context
      const context = {
        ...fields,
        today: new Date(),
        oneYearAgo: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000),
        Math: Math
      };

      // Simple condition evaluation (in production, use a proper expression evaluator)
      const func = new Function(...Object.keys(context), `return ${condition}`);
      return func(...Object.values(context));
    } catch (error) {
      console.error('Error evaluating condition:', condition, error);
      return true; // Default to valid if evaluation fails
    }
  }

  private generateCorrection(rule: ValidationRule, fields: ExtractedReceiptFields): any {
    switch (rule.id) {
      case 'valid_date':
        if (fields.date && fields.date > new Date()) {
          return new Date(); // Set to today if in future
        }
        break;
      case 'total_calculation':
        const subtotal = fields.amount || 0;
        const tax = fields.taxAmount || 0;
        const tip = fields.tipAmount || 0;
        return subtotal + tax + tip;
    }
    return null;
  }

  private applyAutoCorrection(rule: ValidationRule, fields: ExtractedReceiptFields): Partial<ExtractedReceiptFields> {
    const corrections: Partial<ExtractedReceiptFields> = {};

    switch (rule.id) {
      case 'valid_date':
        if (fields.date && fields.date > new Date()) {
          corrections.date = new Date();
        }
        break;
      case 'total_calculation':
        const subtotal = fields.amount || 0;
        const tax = fields.taxAmount || 0;
        const tip = fields.tipAmount || 0;
        corrections.totalAmount = subtotal + tax + tip;
        break;
    }

    return corrections;
  }

  private async validateBusinessLogic(
    fields: ExtractedReceiptFields,
    organizationId: string
  ): Promise<{
    errors: ValidationError[];
    warnings: ValidationWarning[];
    suggestions: ValidationSuggestion[];
  }> {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const suggestions: ValidationSuggestion[] = [];

    // Business hours validation
    if (fields.date) {
      const hour = fields.date.getHours();
      if (hour < 6 || hour > 23) {
        warnings.push({
          id: this.generateId(),
          rule: 'business_hours',
          field: 'date',
          message: 'Receipt time is outside typical business hours',
          currentValue: fields.date,
          suggestion: 'Verify the receipt time is correct'
        });
      }
    }

    // Reasonable amount validation
    if (fields.totalAmount) {
      if (fields.totalAmount > 10000) {
        warnings.push({
          id: this.generateId(),
          rule: 'high_amount',
          field: 'totalAmount',
          message: 'Receipt amount is unusually high',
          currentValue: fields.totalAmount,
          suggestion: 'Verify the amount is correct and consider if approval is needed'
        });
      }

      if (fields.totalAmount < 0.01) {
        errors.push({
          id: this.generateId(),
          rule: 'minimum_amount',
          field: 'totalAmount',
          message: 'Receipt amount must be at least $0.01',
          severity: 'ERROR',
          currentValue: fields.totalAmount,
          autoCorrectible: false
        });
      }
    }

    return { errors, warnings, suggestions };
  }

  private validateFieldFormats(fields: ExtractedReceiptFields): {
    errors: ValidationError[];
    warnings: ValidationWarning[];
    suggestions: ValidationSuggestion[];
  } {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const suggestions: ValidationSuggestion[] = [];

    // Email format validation
    if (fields.merchantEmail && !this.isValidEmail(fields.merchantEmail)) {
      warnings.push({
        id: this.generateId(),
        rule: 'email_format',
        field: 'merchantEmail',
        message: 'Merchant email format appears invalid',
        currentValue: fields.merchantEmail,
        suggestion: 'Verify the email address is correct'
      });
    }

    // Phone format validation
    if (fields.merchantPhone && !this.isValidPhone(fields.merchantPhone)) {
      warnings.push({
        id: this.generateId(),
        rule: 'phone_format',
        field: 'merchantPhone',
        message: 'Merchant phone format appears invalid',
        currentValue: fields.merchantPhone,
        suggestion: 'Verify the phone number is correct'
      });
    }

    // Currency validation
    if (fields.currency && !this.isValidCurrency(fields.currency)) {
      suggestions.push({
        id: this.generateId(),
        field: 'currency',
        currentValue: fields.currency,
        suggestedValue: 'USD',
        confidence: 80,
        reason: 'Currency code not recognized, defaulting to USD',
        source: 'BUSINESS_RULES'
      });
    }

    return { errors, warnings, suggestions };
  }

  private validateCrossFieldConsistency(fields: ExtractedReceiptFields): {
    errors: ValidationError[];
    warnings: ValidationWarning[];
  } {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Check if total matches sum of components
    if (fields.amount && fields.totalAmount && fields.taxAmount !== undefined) {
      const calculatedTotal = fields.amount + (fields.taxAmount || 0) + (fields.tipAmount || 0);
      const difference = Math.abs(calculatedTotal - fields.totalAmount);
      
      if (difference > 0.02) { // Allow for 2 cent rounding difference
        warnings.push({
          id: this.generateId(),
          rule: 'total_mismatch',
          field: 'totalAmount',
          message: `Total amount (${fields.totalAmount}) does not match calculated total (${calculatedTotal})`,
          currentValue: fields.totalAmount,
          suggestion: `Consider correcting total to ${calculatedTotal}`
        });
      }
    }

    // Check if line items sum matches subtotal
    if (fields.items && fields.items.length > 0 && fields.amount) {
      const itemsTotal = fields.items.reduce((sum, item) => sum + (item.totalPrice || 0), 0);
      const difference = Math.abs(itemsTotal - fields.amount);
      
      if (difference > 0.02) {
        warnings.push({
          id: this.generateId(),
          rule: 'items_total_mismatch',
          field: 'amount',
          message: `Subtotal (${fields.amount}) does not match sum of line items (${itemsTotal})`,
          currentValue: fields.amount,
          suggestion: `Verify line items or subtotal amount`
        });
      }
    }

    return { errors, warnings };
  }

  private async findExactMatches(
    fields: ExtractedReceiptFields,
    organizationId: string,
    excludeReceiptId: string
  ): Promise<Array<{ receiptId: string; matchingFields: string[] }>> {
    // In a real implementation, this would query the database
    // For now, return empty array
    return [];
  }

  private async findFuzzyMatches(
    fields: ExtractedReceiptFields,
    organizationId: string,
    excludeReceiptId: string
  ): Promise<Array<{ receiptId: string; matchingFields: string[]; similarity: number }>> {
    // In a real implementation, this would use fuzzy matching algorithms
    return [];
  }

  private async findHashMatches(
    receipt: Receipt,
    organizationId: string
  ): Promise<Array<{ receiptId: string; similarity: number }>> {
    // In a real implementation, this would compare image hashes
    return [];
  }

  private async findContentSimilarity(
    fields: ExtractedReceiptFields,
    organizationId: string,
    excludeReceiptId: string
  ): Promise<Array<{ receiptId: string; similarity: number }>> {
    // In a real implementation, this would use content similarity algorithms
    return [];
  }

  private recalculateConfidence(
    updatedFields: ExtractedReceiptFields,
    corrections: Partial<ExtractedReceiptFields>
  ): number {
    // Increase confidence for manually corrected fields
    const correctionBonus = Object.keys(corrections).length * 10;
    const baseConfidence = updatedFields.confidence?.overall || 0;
    return Math.min(100, baseConfidence + correctionBonus);
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  private isValidPhone(phone: string): boolean {
    const phoneRegex = /^[\+]?[1-9][\d]{0,15}$/;
    return phoneRegex.test(phone.replace(/[\s\-\(\)]/g, ''));
  }

  private isValidCurrency(currency: string): boolean {
    const validCurrencies = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CNY', 'INR'];
    return validCurrencies.includes(currency.toUpperCase());
  }

  private getScoreDeduction(severity: string): number {
    switch (severity) {
      case 'ERROR': return 20;
      case 'WARNING': return 10;
      case 'INFO': return 5;
      default: return 0;
    }
  }

  private isRuleApplicable(rule: ValidationRule, organizationId: string): boolean {
    // In a real implementation, this would check organization-specific rule applicability
    return true;
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ReceiptValidationService } from '../services/ReceiptValidationService';
import { ReceiptCorrectionService } from '../services/ReceiptCorrectionService';

export class ReceiptValidationController {
  private validationService: ReceiptValidationService;
  private correctionService: ReceiptCorrectionService;

  constructor(private em: EntityManager) {
    this.validationService = new ReceiptValidationService(em);
    this.correctionService = new ReceiptCorrectionService(em);
  }

  async validateReceipt(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;

      const receipt = await this.em.findOne('Receipt', {
        id: receiptId,
        organizationId
      });

      if (!receipt) {
        res.status(404).json({
          success: false,
          message: 'Receipt not found'
        });
        return;
      }

      if (!receipt.ocrData?.extractedFields) {
        res.status(400).json({
          success: false,
          message: 'Receipt has not been processed with OCR yet'
        });
        return;
      }

      const validationResult = await this.validationService.validateReceiptData(
        receipt,
        receipt.ocrData.extractedFields,
        organizationId
      );

      res.json({
        success: true,
        data: validationResult,
        message: 'Receipt validation completed'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to validate receipt'
      });
    }
  }

  async detectDuplicates(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;

      const receipt = await this.em.findOne('Receipt', {
        id: receiptId,
        organizationId
      });

      if (!receipt) {
        res.status(404).json({
          success: false,
          message: 'Receipt not found'
        });
        return;
      }

      if (!receipt.ocrData?.extractedFields) {
        res.status(400).json({
          success: false,
          message: 'Receipt has not been processed with OCR yet'
        });
        return;
      }

      const duplicateResult = await this.validationService.detectDuplicateReceipts(
        receipt,
        receipt.ocrData.extractedFields,
        organizationId
      );

      res.json({
        success: true,
        data: duplicateResult,
        message: 'Duplicate detection completed'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to detect duplicates'
      });
    }
  }

  async startCorrectionSession(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;
      const userId = req.user?.id || 'system';

      const session = await this.correctionService.startCorrectionSession(
        receiptId,
        organizationId,
        userId
      );

      res.json({
        success: true,
        data: session,
        message: 'Correction session started'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to start correction session'
      });
    }
  }

  async getCorrectionSession(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;

      const session = await this.correctionService.getCorrectionSession(sessionId);

      if (!session) {
        res.status(404).json({
          success: false,
          message: 'Correction session not found'
        });
        return;
      }

      res.json({
        success: true,
        data: session,
        message: 'Correction session retrieved'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve correction session'
      });
    }
  }

  async applySuggestion(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId, suggestionId } = req.params;
      const userId = req.user?.id || 'system';

      const session = await this.correctionService.applyCorrectionSuggestion(
        sessionId,
        suggestionId,
        userId
      );

      res.json({
        success: true,
        data: session,
        message: 'Correction suggestion applied'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to apply correction suggestion'
      });
    }
  }

  async applyManualCorrection(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;
      const { field, value, reason } = req.body;
      const userId = req.user?.id || 'system';

      if (!field || value === undefined) {
        res.status(400).json({
          success: false,
          message: 'Field and value are required'
        });
        return;
      }

      const session = await this.correctionService.applyManualCorrection(
        sessionId,
        field,
        value,
        userId,
        reason
      );

      res.json({
        success: true,
        data: session,
        message: 'Manual correction applied'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to apply manual correction'
      });
    }
  }

  async completeCorrectionSession(req: Request, res: Response): Promise<void> {
    try {
      const { sessionId } = req.params;
      const userId = req.user?.id || 'system';

      const receipt = await this.correctionService.completeCorrectionSession(
        sessionId,
        userId
      );

      res.json({
        success: true,
        data: receipt,
        message: 'Correction session completed'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to complete correction session'
      });
    }
  }

  async getValidationRules(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const rules = await this.validationService.getValidationRules(organizationId);

      res.json({
        success: true,
        data: rules,
        message: 'Validation rules retrieved'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve validation rules'
      });
    }
  }

  async createValidationRule(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const ruleData = req.body;
      const createdBy = req.user?.id || 'system';

      const rule = await this.validationService.createValidationRule(
        ruleData,
        organizationId,
        createdBy
      );

      res.status(201).json({
        success: true,
        data: rule,
        message: 'Validation rule created'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to create validation rule'
      });
    }
  }

  async getValidationAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        startDate,
        endDate,
        groupBy = 'day'
      } = req.query;

      // Build filter conditions
      const whereClause: any = { organizationId };

      if (startDate || endDate) {
        whereClause.updatedAt = {};
        if (startDate) {
          whereClause.updatedAt.$gte = new Date(startDate as string);
        }
        if (endDate) {
          whereClause.updatedAt.$lte = new Date(endDate as string);
        }
      }

      // Get receipts with validation data
      const receipts = await this.em.find('Receipt', {
        ...whereClause,
        validationResults: { $ne: null }
      });

      // Calculate analytics
      const analytics = {
        totalValidated: receipts.length,
        averageValidationScore: this.calculateAverageScore(receipts),
        validationDistribution: this.calculateValidationDistribution(receipts),
        commonErrors: this.calculateCommonErrors(receipts),
        correctionStats: this.calculateCorrectionStats(receipts),
        duplicateStats: this.calculateDuplicateStats(receipts),
        validationTrend: this.calculateValidationTrend(receipts, groupBy as string),
        fieldAccuracy: this.calculateFieldAccuracy(receipts)
      };

      res.json({
        success: true,
        data: analytics,
        message: 'Validation analytics retrieved'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve validation analytics'
      });
    }
  }

  private calculateAverageScore(receipts: any[]): number {
    if (receipts.length === 0) return 0;
    
    const totalScore = receipts.reduce((sum, receipt) => {
      return sum + (receipt.validationResults?.qualityScore || 0);
    }, 0);
    
    return totalScore / receipts.length;
  }

  private calculateValidationDistribution(receipts: any[]): Record<string, number> {
    const distribution = {
      'excellent (90-100)': 0,
      'good (70-89)': 0,
      'fair (50-69)': 0,
      'poor (0-49)': 0
    };

    receipts.forEach(receipt => {
      const score = receipt.validationResults?.qualityScore || 0;
      if (score >= 90) {
        distribution['excellent (90-100)']++;
      } else if (score >= 70) {
        distribution['good (70-89)']++;
      } else if (score >= 50) {
        distribution['fair (50-69)']++;
      } else {
        distribution['poor (0-49)']++;
      }
    });

    return distribution;
  }

  private calculateCommonErrors(receipts: any[]): Array<{ error: string; count: number; percentage: number }> {
    const errorCounts: Record<string, number> = {};
    let totalErrors = 0;

    receipts.forEach(receipt => {
      const issues = receipt.validationResults?.issues || [];
      issues.forEach((issue: any) => {
        errorCounts[issue.type] = (errorCounts[issue.type] || 0) + 1;
        totalErrors++;
      });
    });

    return Object.entries(errorCounts)
      .map(([error, count]) => ({
        error,
        count,
        percentage: totalErrors > 0 ? (count / totalErrors) * 100 : 0
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }

  private calculateCorrectionStats(receipts: any[]): {
    totalCorrected: number;
    averageCorrectionsPerReceipt: number;
    correctionTypes: Record<string, number>;
  } {
    let totalCorrected = 0;
    let totalCorrections = 0;
    const correctionTypes: Record<string, number> = {};

    receipts.forEach(receipt => {
      const correctionSession = receipt.customFields?.correctionSession;
      if (correctionSession) {
        totalCorrected++;
        totalCorrections += correctionSession.correctionsApplied || 0;
        
        Object.entries(correctionSession.correctionTypes || {}).forEach(([type, count]) => {
          correctionTypes[type] = (correctionTypes[type] || 0) + (count as number);
        });
      }
    });

    return {
      totalCorrected,
      averageCorrectionsPerReceipt: totalCorrected > 0 ? totalCorrections / totalCorrected : 0,
      correctionTypes
    };
  }

  private calculateDuplicateStats(receipts: any[]): {
    totalDuplicates: number;
    duplicateRate: number;
    detectionMethods: Record<string, number>;
  } {
    let totalDuplicates = 0;
    const detectionMethods: Record<string, number> = {};

    receipts.forEach(receipt => {
      const duplicateAnalysis = receipt.duplicateAnalysis;
      if (duplicateAnalysis?.isDuplicate) {
        totalDuplicates++;
        const method = duplicateAnalysis.comparisonMethod;
        detectionMethods[method] = (detectionMethods[method] || 0) + 1;
      }
    });

    return {
      totalDuplicates,
      duplicateRate: receipts.length > 0 ? (totalDuplicates / receipts.length) * 100 : 0,
      detectionMethods
    };
  }

  private calculateValidationTrend(receipts: any[], groupBy: string): Array<{
    period: string;
    count: number;
    averageScore: number;
    errorRate: number;
  }> {
    const trendMap = new Map<string, { count: number; totalScore: number; errorCount: number }>();

    receipts.forEach(receipt => {
      if (!receipt.updatedAt) return;

      let period: string;
      const date = new Date(receipt.updatedAt);

      switch (groupBy) {
        case 'hour':
          period = date.toISOString().substring(0, 13);
          break;
        case 'day':
          period = date.toISOString().substring(0, 10);
          break;
        case 'week':
          const weekStart = new Date(date);
          weekStart.setDate(date.getDate() - date.getDay());
          period = weekStart.toISOString().substring(0, 10);
          break;
        case 'month':
          period = date.toISOString().substring(0, 7);
          break;
        default:
          period = date.toISOString().substring(0, 10);
      }

      if (!trendMap.has(period)) {
        trendMap.set(period, { count: 0, totalScore: 0, errorCount: 0 });
      }

      const trend = trendMap.get(period)!;
      trend.count++;
      trend.totalScore += receipt.validationResults?.qualityScore || 0;
      trend.errorCount += (receipt.validationResults?.issues?.length || 0) > 0 ? 1 : 0;
    });

    return Array.from(trendMap.entries())
      .map(([period, data]) => ({
        period,
        count: data.count,
        averageScore: data.count > 0 ? data.totalScore / data.count : 0,
        errorRate: data.count > 0 ? (data.errorCount / data.count) * 100 : 0
      }))
      .sort((a, b) => a.period.localeCompare(b.period));
  }

  private calculateFieldAccuracy(receipts: any[]): Record<string, {
    totalAttempts: number;
    successfulExtractions: number;
    accuracyRate: number;
  }> {
    const fieldStats: Record<string, { totalAttempts: number; successfulExtractions: number }> = {};

    receipts.forEach(receipt => {
      const extractedFields = receipt.ocrData?.extractedFields || {};
      
      // Common fields to track
      const fieldsToTrack = ['merchantName', 'totalAmount', 'date', 'taxAmount', 'currency'];
      
      fieldsToTrack.forEach(field => {
        if (!fieldStats[field]) {
          fieldStats[field] = { totalAttempts: 0, successfulExtractions: 0 };
        }
        
        fieldStats[field].totalAttempts++;
        
        if (extractedFields[field] !== undefined && extractedFields[field] !== null && extractedFields[field] !== '') {
          fieldStats[field].successfulExtractions++;
        }
      });
    });

    // Calculate accuracy rates
    const result: Record<string, any> = {};
    Object.entries(fieldStats).forEach(([field, stats]) => {
      result[field] = {
        ...stats,
        accuracyRate: stats.totalAttempts > 0 ? (stats.successfulExtractions / stats.totalAttempts) * 100 : 0
      };
    });

    return result;
  }
}
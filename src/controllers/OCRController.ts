import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ReceiptProcessingService } from '../services/ReceiptProcessingService';
import { OCRService, OCRConfig } from '../services/OCRService';

export class OCRController {
  private receiptProcessingService: ReceiptProcessingService;
  private ocrService: OCRService;

  constructor(private em: EntityManager) {
    // Initialize OCR service with configuration
    const ocrConfig: OCRConfig = {
      provider: 'AWS_TEXTRACT',
      region: process.env.AWS_REGION || 'us-east-1',
      enableAsyncProcessing: true,
      confidenceThreshold: 80,
      maxRetries: 3,
      timeoutMs: 30000
    };

    this.ocrService = new OCRService(em, ocrConfig);
    this.receiptProcessingService = new ReceiptProcessingService(em, this.ocrService);
  }

  async processReceipt(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;
      const { 
        priority = 'NORMAL',
        enhanceImage = false,
        detectTables = true,
        detectForms = true,
        extractLineItems = true,
        validateFields = true,
        immediate = false
      } = req.body;

      const options = {
        enhanceImage,
        detectTables,
        detectForms,
        extractLineItems,
        validateFields
      };

      if (immediate) {
        // Process immediately
        const result = await this.receiptProcessingService.processReceiptImmediately(
          receiptId,
          organizationId,
          options
        );

        res.json({
          success: true,
          data: result,
          message: 'Receipt processed successfully'
        });
      } else {
        // Queue for processing
        const queueId = await this.receiptProcessingService.queueReceiptForProcessing(
          receiptId,
          organizationId,
          priority,
          options
        );

        res.json({
          success: true,
          data: { queueId },
          message: 'Receipt queued for processing'
        });
      }

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to process receipt'
      });
    }
  }

  async batchProcessReceipts(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { 
        receiptIds,
        enhanceImage = false,
        detectTables = true,
        detectForms = true,
        extractLineItems = true,
        validateFields = true
      } = req.body;

      if (!Array.isArray(receiptIds) || receiptIds.length === 0) {
        res.status(400).json({
          success: false,
          message: 'Receipt IDs array is required and cannot be empty'
        });
        return;
      }

      const options = {
        enhanceImage,
        detectTables,
        detectForms,
        extractLineItems,
        validateFields
      };

      const results = await this.receiptProcessingService.batchProcessReceipts(
        receiptIds,
        organizationId,
        options
      );

      const summary = {
        total: results.length,
        successful: results.filter(r => r.success).length,
        failed: results.filter(r => !r.success).length,
        averageProcessingTime: results.reduce((sum, r) => sum + r.processingTime, 0) / results.length,
        averageConfidence: results
          .filter(r => r.success && r.ocrResult)
          .reduce((sum, r) => sum + r.ocrResult!.confidence, 0) / results.filter(r => r.success).length || 0
      };

      res.json({
        success: true,
        data: {
          results,
          summary
        },
        message: `Batch processing completed: ${summary.successful} successful, ${summary.failed} failed`
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to process batch receipts'
      });
    }
  }

  async getProcessingStatus(req: Request, res: Response): Promise<void> {
    try {
      const { queueId } = req.params;

      const status = await this.receiptProcessingService.getProcessingStatus(queueId);

      if (!status) {
        res.status(404).json({
          success: false,
          message: 'Processing queue item not found'
        });
        return;
      }

      res.json({
        success: true,
        data: status,
        message: 'Processing status retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve processing status'
      });
    }
  }

  async getQueueStatus(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const queueStatus = await this.receiptProcessingService.getQueueStatus();
      const processingStats = this.receiptProcessingService.getProcessingStats();

      res.json({
        success: true,
        data: {
          queue: queueStatus,
          stats: processingStats
        },
        message: 'Queue status retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve queue status'
      });
    }
  }

  async retryProcessing(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;
      const { 
        enhanceImage = true,
        detectTables = true,
        detectForms = true,
        extractLineItems = true,
        validateFields = true
      } = req.body;

      const options = {
        enhanceImage,
        detectTables,
        detectForms,
        extractLineItems,
        validateFields
      };

      const result = await this.receiptProcessingService.retryFailedProcessing(
        receiptId,
        organizationId,
        options
      );

      res.json({
        success: true,
        data: result,
        message: 'Receipt processing retry completed'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to retry receipt processing'
      });
    }
  }

  async getOCRCapabilities(req: Request, res: Response): Promise<void> {
    try {
      const capabilities = this.ocrService.getProviderCapabilities();

      res.json({
        success: true,
        data: capabilities,
        message: 'OCR provider capabilities retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve OCR capabilities'
      });
    }
  }

  async getProcessingAnalytics(req: Request, res: Response): Promise<void> {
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
        whereClause.processedAt = {};
        if (startDate) {
          whereClause.processedAt.$gte = new Date(startDate as string);
        }
        if (endDate) {
          whereClause.processedAt.$lte = new Date(endDate as string);
        }
      }

      // Get processed receipts
      const receipts = await this.em.find('Receipt', {
        ...whereClause,
        status: { $in: ['PROCESSED', 'VERIFIED'] },
        ocrData: { $ne: null }
      });

      // Calculate analytics
      const analytics = {
        totalProcessed: receipts.length,
        averageConfidence: receipts.reduce((sum, r) => sum + (r.ocrData?.confidence || 0), 0) / receipts.length || 0,
        averageProcessingTime: receipts.reduce((sum, r) => sum + (r.ocrData?.processingTime || 0), 0) / receipts.length || 0,
        confidenceDistribution: this.calculateConfidenceDistribution(receipts),
        processingTimeDistribution: this.calculateProcessingTimeDistribution(receipts),
        fieldExtractionSuccess: this.calculateFieldExtractionSuccess(receipts),
        providerPerformance: this.calculateProviderPerformance(receipts),
        processingTrend: this.calculateProcessingTrend(receipts, groupBy as string)
      };

      res.json({
        success: true,
        data: analytics,
        message: 'OCR processing analytics retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve processing analytics'
      });
    }
  }

  private calculateConfidenceDistribution(receipts: any[]): Record<string, number> {
    const distribution = {
      'high (90-100%)': 0,
      'medium (70-89%)': 0,
      'low (50-69%)': 0,
      'very_low (0-49%)': 0
    };

    receipts.forEach(receipt => {
      const confidence = receipt.ocrData?.confidence || 0;
      if (confidence >= 90) {
        distribution['high (90-100%)']++;
      } else if (confidence >= 70) {
        distribution['medium (70-89%)']++;
      } else if (confidence >= 50) {
        distribution['low (50-69%)']++;
      } else {
        distribution['very_low (0-49%)']++;
      }
    });

    return distribution;
  }

  private calculateProcessingTimeDistribution(receipts: any[]): Record<string, number> {
    const distribution = {
      'fast (<5s)': 0,
      'medium (5-15s)': 0,
      'slow (15-30s)': 0,
      'very_slow (>30s)': 0
    };

    receipts.forEach(receipt => {
      const processingTime = receipt.ocrData?.processingTime || 0;
      if (processingTime < 5000) {
        distribution['fast (<5s)']++;
      } else if (processingTime < 15000) {
        distribution['medium (5-15s)']++;
      } else if (processingTime < 30000) {
        distribution['slow (15-30s)']++;
      } else {
        distribution['very_slow (>30s)']++;
      }
    });

    return distribution;
  }

  private calculateFieldExtractionSuccess(receipts: any[]): Record<string, number> {
    const fieldSuccess = {
      merchantName: 0,
      amount: 0,
      date: 0,
      totalAmount: 0,
      taxAmount: 0
    };

    receipts.forEach(receipt => {
      const fields = receipt.ocrData?.extractedFields || {};
      if (fields.merchantName) fieldSuccess.merchantName++;
      if (fields.amount) fieldSuccess.amount++;
      if (fields.date) fieldSuccess.date++;
      if (fields.totalAmount) fieldSuccess.totalAmount++;
      if (fields.taxAmount) fieldSuccess.taxAmount++;
    });

    // Convert to percentages
    const total = receipts.length;
    Object.keys(fieldSuccess).forEach(key => {
      fieldSuccess[key] = total > 0 ? (fieldSuccess[key] / total) * 100 : 0;
    });

    return fieldSuccess;
  }

  private calculateProviderPerformance(receipts: any[]): Record<string, any> {
    const providerStats: Record<string, any> = {};

    receipts.forEach(receipt => {
      const provider = receipt.ocrData?.ocrProvider || 'unknown';
      if (!providerStats[provider]) {
        providerStats[provider] = {
          count: 0,
          totalConfidence: 0,
          totalProcessingTime: 0
        };
      }

      providerStats[provider].count++;
      providerStats[provider].totalConfidence += receipt.ocrData?.confidence || 0;
      providerStats[provider].totalProcessingTime += receipt.ocrData?.processingTime || 0;
    });

    // Calculate averages
    Object.keys(providerStats).forEach(provider => {
      const stats = providerStats[provider];
      stats.averageConfidence = stats.count > 0 ? stats.totalConfidence / stats.count : 0;
      stats.averageProcessingTime = stats.count > 0 ? stats.totalProcessingTime / stats.count : 0;
      delete stats.totalConfidence;
      delete stats.totalProcessingTime;
    });

    return providerStats;
  }

  private calculateProcessingTrend(receipts: any[], groupBy: string): Array<{ period: string; count: number; averageConfidence: number }> {
    const trendMap = new Map<string, { count: number; totalConfidence: number }>();

    receipts.forEach(receipt => {
      if (!receipt.processedAt) return;

      let period: string;
      const date = new Date(receipt.processedAt);

      switch (groupBy) {
        case 'hour':
          period = date.toISOString().substring(0, 13); // YYYY-MM-DDTHH
          break;
        case 'day':
          period = date.toISOString().substring(0, 10); // YYYY-MM-DD
          break;
        case 'week':
          const weekStart = new Date(date);
          weekStart.setDate(date.getDate() - date.getDay());
          period = weekStart.toISOString().substring(0, 10);
          break;
        case 'month':
          period = date.toISOString().substring(0, 7); // YYYY-MM
          break;
        default:
          period = date.toISOString().substring(0, 10);
      }

      if (!trendMap.has(period)) {
        trendMap.set(period, { count: 0, totalConfidence: 0 });
      }

      const trend = trendMap.get(period)!;
      trend.count++;
      trend.totalConfidence += receipt.ocrData?.confidence || 0;
    });

    return Array.from(trendMap.entries())
      .map(([period, data]) => ({
        period,
        count: data.count,
        averageConfidence: data.count > 0 ? data.totalConfidence / data.count : 0
      }))
      .sort((a, b) => a.period.localeCompare(b.period));
  }
}
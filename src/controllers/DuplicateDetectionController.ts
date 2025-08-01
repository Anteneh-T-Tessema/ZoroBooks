import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { IntelligentDuplicateDetectionService, DuplicateDetectionConfig } from '../services/IntelligentDuplicateDetectionService';
import { Expense } from '../models/Expense';
import { Receipt } from '../models/Receipt';

export class DuplicateDetectionController {
  private duplicateDetectionService: IntelligentDuplicateDetectionService;

  constructor(private em: EntityManager) {
    this.duplicateDetectionService = new IntelligentDuplicateDetectionService(em);
  }

  async detectDuplicates(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { organizationId } = req.user as any;

      // Find the expense
      const expense = await this.em.findOne(Expense, { 
        id: expenseId, 
        organizationId 
      });

      if (!expense) {
        res.status(404).json({
          success: false,
          error: 'Expense not found'
        });
        return;
      }

      // Find associated receipts
      const receipts = await this.em.find(Receipt, { 
        expenseId: expense.id 
      });

      // Run duplicate detection
      const result = await this.duplicateDetectionService.detectDuplicates(expense, receipts);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error detecting duplicates:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to detect duplicates'
      });
    }
  }

  async batchDetectDuplicates(req: Request, res: Response): Promise<void> {
    try {
      const { expenseIds, config } = req.body;
      const { organizationId } = req.user as any;

      if (!Array.isArray(expenseIds) || expenseIds.length === 0) {
        res.status(400).json({
          success: false,
          error: 'expenseIds must be a non-empty array'
        });
        return;
      }

      // Create service with custom config if provided
      const service = config ? 
        new IntelligentDuplicateDetectionService(this.em, config) :
        this.duplicateDetectionService;

      const results = [];

      for (const expenseId of expenseIds) {
        try {
          const expense = await this.em.findOne(Expense, { 
            id: expenseId, 
            organizationId 
          });

          if (!expense) {
            results.push({
              expenseId,
              success: false,
              error: 'Expense not found'
            });
            continue;
          }

          const receipts = await this.em.find(Receipt, { 
            expenseId: expense.id 
          });

          const result = await service.detectDuplicates(expense, receipts);
          
          results.push({
            expenseId,
            success: true,
            data: result
          });

        } catch (error) {
          results.push({
            expenseId,
            success: false,
            error: error.message
          });
        }
      }

      res.json({
        success: true,
        data: {
          results,
          summary: {
            total: expenseIds.length,
            successful: results.filter(r => r.success).length,
            failed: results.filter(r => !r.success).length,
            duplicatesFound: results
              .filter(r => r.success && r.data?.isDuplicate)
              .length
          }
        }
      });

    } catch (error) {
      console.error('Error in batch duplicate detection:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to perform batch duplicate detection'
      });
    }
  }

  async createDuplicateCluster(req: Request, res: Response): Promise<void> {
    try {
      const { 
        masterExpenseId, 
        duplicateExpenseIds, 
        detectionMethod, 
        confidence 
      } = req.body;
      const { organizationId, userId } = req.user as any;

      if (!masterExpenseId || !Array.isArray(duplicateExpenseIds) || duplicateExpenseIds.length === 0) {
        res.status(400).json({
          success: false,
          error: 'masterExpenseId and duplicateExpenseIds are required'
        });
        return;
      }

      // Verify all expenses exist and belong to the organization
      const allExpenseIds = [masterExpenseId, ...duplicateExpenseIds];
      const expenses = await this.em.find(Expense, {
        id: { $in: allExpenseIds },
        organizationId
      });

      if (expenses.length !== allExpenseIds.length) {
        res.status(400).json({
          success: false,
          error: 'One or more expenses not found or do not belong to organization'
        });
        return;
      }

      const cluster = await this.duplicateDetectionService.createDuplicateCluster(
        masterExpenseId,
        duplicateExpenseIds,
        organizationId,
        detectionMethod || 'MANUAL',
        confidence || 100
      );

      res.status(201).json({
        success: true,
        data: cluster
      });

    } catch (error) {
      console.error('Error creating duplicate cluster:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to create duplicate cluster'
      });
    }
  }

  async resolveDuplicateCluster(req: Request, res: Response): Promise<void> {
    try {
      const { clusterId } = req.params;
      const { resolution, notes } = req.body;
      const { userId } = req.user as any;

      if (!['MERGE', 'KEEP_SEPARATE', 'FALSE_POSITIVE'].includes(resolution)) {
        res.status(400).json({
          success: false,
          error: 'Invalid resolution. Must be MERGE, KEEP_SEPARATE, or FALSE_POSITIVE'
        });
        return;
      }

      await this.duplicateDetectionService.resolveDuplicateCluster(
        clusterId,
        resolution,
        userId,
        notes
      );

      res.json({
        success: true,
        message: 'Duplicate cluster resolved successfully'
      });

    } catch (error) {
      console.error('Error resolving duplicate cluster:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to resolve duplicate cluster'
      });
    }
  }

  async getDuplicateInsights(req: Request, res: Response): Promise<void> {
    try {
      const { timeframe = 'month' } = req.query;
      const { organizationId } = req.user as any;

      if (!['week', 'month', 'quarter'].includes(timeframe as string)) {
        res.status(400).json({
          success: false,
          error: 'Invalid timeframe. Must be week, month, or quarter'
        });
        return;
      }

      const insights = await this.duplicateDetectionService.getDuplicateInsights(
        organizationId,
        timeframe as 'week' | 'month' | 'quarter'
      );

      res.json({
        success: true,
        data: insights
      });

    } catch (error) {
      console.error('Error getting duplicate insights:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get duplicate insights'
      });
    }
  }

  async updateDetectionConfig(req: Request, res: Response): Promise<void> {
    try {
      const { config } = req.body;
      const { organizationId } = req.user as any;

      // Validate config
      const validKeys = [
        'enableImageHashing',
        'enableContentAnalysis', 
        'enableMetadataComparison',
        'enableTemporalAnalysis',
        'confidenceThreshold',
        'timeWindowHours',
        'amountTolerancePercent',
        'textSimilarityThreshold'
      ];

      const invalidKeys = Object.keys(config).filter(key => !validKeys.includes(key));
      if (invalidKeys.length > 0) {
        res.status(400).json({
          success: false,
          error: `Invalid config keys: ${invalidKeys.join(', ')}`
        });
        return;
      }

      // Validate ranges
      if (config.confidenceThreshold !== undefined && 
          (config.confidenceThreshold < 0 || config.confidenceThreshold > 100)) {
        res.status(400).json({
          success: false,
          error: 'confidenceThreshold must be between 0 and 100'
        });
        return;
      }

      if (config.amountTolerancePercent !== undefined && 
          (config.amountTolerancePercent < 0 || config.amountTolerancePercent > 50)) {
        res.status(400).json({
          success: false,
          error: 'amountTolerancePercent must be between 0 and 50'
        });
        return;
      }

      if (config.textSimilarityThreshold !== undefined && 
          (config.textSimilarityThreshold < 0 || config.textSimilarityThreshold > 1)) {
        res.status(400).json({
          success: false,
          error: 'textSimilarityThreshold must be between 0 and 1'
        });
        return;
      }

      // In production, this would save to database
      console.log(`Updated duplicate detection config for organization ${organizationId}:`, config);

      res.json({
        success: true,
        message: 'Duplicate detection configuration updated successfully',
        data: config
      });

    } catch (error) {
      console.error('Error updating detection config:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to update detection configuration'
      });
    }
  }

  async getDetectionConfig(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;

      // In production, this would load from database
      const defaultConfig: DuplicateDetectionConfig = {
        enableImageHashing: true,
        enableContentAnalysis: true,
        enableMetadataComparison: true,
        enableTemporalAnalysis: true,
        confidenceThreshold: 80,
        timeWindowHours: 72,
        amountTolerancePercent: 2,
        textSimilarityThreshold: 0.85
      };

      res.json({
        success: true,
        data: defaultConfig
      });

    } catch (error) {
      console.error('Error getting detection config:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get detection configuration'
      });
    }
  }

  async testDetectionMethods(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId, methods } = req.body;
      const { organizationId } = req.user as any;

      if (!expenseId || !Array.isArray(methods)) {
        res.status(400).json({
          success: false,
          error: 'expenseId and methods array are required'
        });
        return;
      }

      const validMethods = ['HASH_MATCHING', 'IMAGE_HASHING', 'CONTENT_ANALYSIS', 'TEMPORAL_ANALYSIS'];
      const invalidMethods = methods.filter(m => !validMethods.includes(m));
      
      if (invalidMethods.length > 0) {
        res.status(400).json({
          success: false,
          error: `Invalid methods: ${invalidMethods.join(', ')}`
        });
        return;
      }

      const expense = await this.em.findOne(Expense, { 
        id: expenseId, 
        organizationId 
      });

      if (!expense) {
        res.status(404).json({
          success: false,
          error: 'Expense not found'
        });
        return;
      }

      const receipts = await this.em.find(Receipt, { 
        expenseId: expense.id 
      });

      // Create custom config to enable only requested methods
      const testConfig: Partial<DuplicateDetectionConfig> = {
        enableImageHashing: methods.includes('IMAGE_HASHING'),
        enableContentAnalysis: methods.includes('CONTENT_ANALYSIS'),
        enableMetadataComparison: methods.includes('HASH_MATCHING'),
        enableTemporalAnalysis: methods.includes('TEMPORAL_ANALYSIS')
      };

      const testService = new IntelligentDuplicateDetectionService(this.em, testConfig);
      const result = await testService.detectDuplicates(expense, receipts);

      res.json({
        success: true,
        data: {
          ...result,
          testedMethods: methods,
          config: testConfig
        }
      });

    } catch (error) {
      console.error('Error testing detection methods:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to test detection methods'
      });
    }
  }
}
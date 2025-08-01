import { Request, Response } from 'express';
import { RealTimePolicyValidationService } from '../services/RealTimePolicyValidationService';
import { ExpenseData } from '../services/PolicyViolationService';
import { logger, LogCategory } from '../utils/logger';

export class RealTimePolicyValidationController {
  private validationService: RealTimePolicyValidationService;

  constructor() {
    // This would be injected in a real application
    this.validationService = new RealTimePolicyValidationService(null as any);
  }

  /**
   * Validate expense in real-time
   */
  async validateExpense(req: Request, res: Response): Promise<void> {
    try {
      const { expenseData, organizationId } = req.body;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      if (!expenseData || !organizationId) {
        res.status(400).json({ 
          error: 'Missing required fields',
          message: 'expenseData and organizationId are required'
        });
        return;
      }

      const validation = await this.validationService.validateExpenseRealTime(
        expenseData as ExpenseData,
        organizationId,
        userId
      );

      res.json({
        success: true,
        data: validation,
        message: validation.isValid ? 'Expense passes all policy checks' : 'Policy violations detected'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to validate expense', req.body, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to validate expense',
        message: (error as Error).message
      });
    }
  }

  /**
   * Get validation preview before saving
   */
  async getValidationPreview(req: Request, res: Response): Promise<void> {
    try {
      const { expenseData, organizationId } = req.body;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const preview = await this.validationService.getValidationPreview(
        expenseData,
        organizationId,
        userId
      );

      res.json({
        success: true,
        data: preview,
        message: 'Validation preview generated successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get validation preview', req.body, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to get validation preview',
        message: (error as Error).message
      });
    }
  }

  /**
   * Request policy exception
   */
  async requestPolicyException(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId, violationId, reason, organizationId } = req.body;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      if (!expenseId || !violationId || !reason || !organizationId) {
        res.status(400).json({
          error: 'Missing required fields',
          message: 'expenseId, violationId, reason, and organizationId are required'
        });
        return;
      }

      const exception = await this.validationService.requestPolicyException(
        expenseId,
        violationId,
        userId,
        reason,
        organizationId
      );

      res.status(201).json({
        success: true,
        data: exception,
        message: 'Policy exception requested successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to request policy exception', req.body, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to request policy exception',
        message: (error as Error).message
      });
    }
  }

  /**
   * Process policy exception (approve/reject)
   */
  async processPolicyException(req: Request, res: Response): Promise<void> {
    try {
      const { exceptionId } = req.params;
      const { decision, comments } = req.body;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      if (!decision || !['approved', 'rejected'].includes(decision)) {
        res.status(400).json({
          error: 'Invalid decision',
          message: 'Decision must be either "approved" or "rejected"'
        });
        return;
      }

      const exception = await this.validationService.processPolicyException(
        exceptionId,
        userId,
        decision,
        comments
      );

      res.json({
        success: true,
        data: exception,
        message: `Policy exception ${decision} successfully`
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to process policy exception', 
        { exceptionId: req.params.exceptionId, ...req.body }, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to process policy exception',
        message: (error as Error).message
      });
    }
  }

  /**
   * Batch validate multiple expenses
   */
  async batchValidateExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { expenses, organizationId } = req.body;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      if (!Array.isArray(expenses) || !organizationId) {
        res.status(400).json({
          error: 'Invalid request',
          message: 'expenses must be an array and organizationId is required'
        });
        return;
      }

      const results = await Promise.all(
        expenses.map(async (expense, index) => {
          try {
            const validation = await this.validationService.validateExpenseRealTime(
              expense as ExpenseData,
              organizationId,
              userId
            );
            return {
              index,
              expenseId: expense.id,
              validation,
              success: true
            };
          } catch (error) {
            return {
              index,
              expenseId: expense.id,
              error: (error as Error).message,
              success: false
            };
          }
        })
      );

      const summary = {
        total: results.length,
        valid: results.filter(r => r.success && r.validation?.isValid).length,
        invalid: results.filter(r => r.success && !r.validation?.isValid).length,
        errors: results.filter(r => !r.success).length
      };

      res.json({
        success: true,
        data: {
          results,
          summary
        },
        message: `Batch validation completed: ${summary.valid} valid, ${summary.invalid} invalid, ${summary.errors} errors`
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to batch validate expenses', req.body, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to batch validate expenses',
        message: (error as Error).message
      });
    }
  }

  /**
   * Get compliance score for user/department
   */
  async getComplianceScore(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId: targetUserId, department, timeRange } = req.query;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      // This would calculate compliance scores based on historical data
      // For now, return mock data
      const complianceData = {
        overallScore: 85,
        breakdown: {
          policyAdherence: 88,
          receiptCompliance: 92,
          approvalCompliance: 78,
          timingCompliance: 85,
          categoryAccuracy: 90
        },
        trends: {
          lastMonth: 82,
          thisMonth: 85,
          trend: 'improving'
        },
        recommendations: [
          'Improve approval compliance by submitting high-value expenses for approval',
          'Upload receipts within 7 days of expense to improve timing compliance'
        ]
      };

      res.json({
        success: true,
        data: complianceData,
        message: 'Compliance score retrieved successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get compliance score', req.query, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to get compliance score',
        message: (error as Error).message
      });
    }
  }

  /**
   * Get policy validation statistics
   */
  async getValidationStatistics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, timeRange } = req.query;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      // This would calculate statistics from historical validation data
      // For now, return mock data
      const statistics = {
        totalValidations: 1250,
        validationsByResult: {
          passed: 875,
          failed: 375
        },
        commonViolations: [
          { type: 'receipt_required', count: 180, percentage: 48 },
          { type: 'spending_limit', count: 95, count: 25 },
          { type: 'approval_threshold', count: 70, percentage: 19 },
          { type: 'category_restriction', count: 30, percentage: 8 }
        ],
        complianceTrends: {
          daily: [85, 87, 83, 89, 91, 88, 86],
          weekly: [86, 88, 85, 89],
          monthly: [84, 86, 88]
        },
        averageComplianceScore: 86,
        exceptionsRequested: 45,
        exceptionsApproved: 32
      };

      res.json({
        success: true,
        data: statistics,
        message: 'Validation statistics retrieved successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get validation statistics', req.query, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to get validation statistics',
        message: (error as Error).message
      });
    }
  }
}
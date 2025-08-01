import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ExpenseService, CreateExpenseRequest, UpdateExpenseRequest, ExpenseSearchCriteria, BulkExpenseOperation, ExpenseStatus } from '../services/ExpenseService';

export class ExpenseController {
  private expenseService: ExpenseService;

  constructor(private em: EntityManager) {
    this.expenseService = new ExpenseService(em);
  }

  async createExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const expenseData: CreateExpenseRequest = {
        ...req.body,
        organizationId,
        employeeId: req.body.employeeId || userId // Default to current user if not specified
      };

      // Validate required fields
      if (!expenseData.merchantName) {
        res.status(400).json({
          success: false,
          error: 'Merchant name is required'
        });
        return;
      }

      if (expenseData.baseAmount === undefined || expenseData.baseAmount === null) {
        res.status(400).json({
          success: false,
          error: 'Base amount is required'
        });
        return;
      }

      if (!expenseData.currency) {
        res.status(400).json({
          success: false,
          error: 'Currency is required'
        });
        return;
      }

      if (!expenseData.expenseDate) {
        res.status(400).json({
          success: false,
          error: 'Expense date is required'
        });
        return;
      }

      if (!expenseData.paymentMethod) {
        res.status(400).json({
          success: false,
          error: 'Payment method is required'
        });
        return;
      }

      // Convert date string to Date object if needed
      if (typeof expenseData.expenseDate === 'string') {
        expenseData.expenseDate = new Date(expenseData.expenseDate);
      }

      const result = await this.expenseService.createExpense(expenseData, userId);

      res.status(201).json({
        success: true,
        data: {
          expense: result.expense,
          validation: result.validationResult,
          duplicateCheck: result.duplicateCheck,
          aiSuggestion: result.aiSuggestion
        }
      });

    } catch (error) {
      console.error('Error creating expense:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to create expense'
      });
    }
  }

  async updateExpense(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { organizationId, userId } = req.user as any;
      const updateData: UpdateExpenseRequest = req.body;

      // Convert date string to Date object if needed
      if (updateData.expenseDate && typeof updateData.expenseDate === 'string') {
        updateData.expenseDate = new Date(updateData.expenseDate);
      }

      const result = await this.expenseService.updateExpense(
        expenseId,
        updateData,
        userId,
        organizationId
      );

      res.json({
        success: true,
        data: {
          expense: result.expense,
          validation: result.validationResult
        }
      });

    } catch (error) {
      console.error('Error updating expense:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Expense not found'
        });
      } else if (error.message.includes('cannot be updated') || error.message.includes('Insufficient permissions')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('Validation failed')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to update expense'
        });
      }
    }
  }

  async getExpense(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { organizationId, userId } = req.user as any;

      const expense = await this.expenseService.getExpense(expenseId, organizationId, userId);

      if (!expense) {
        res.status(404).json({
          success: false,
          error: 'Expense not found'
        });
        return;
      }

      res.json({
        success: true,
        data: expense
      });

    } catch (error) {
      console.error('Error getting expense:', error);
      
      if (error.message.includes('Insufficient permissions')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to retrieve expense'
        });
      }
    }
  }

  async searchExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      
      // Build search criteria from query parameters
      const criteria: ExpenseSearchCriteria = {
        organizationId,
        ...req.query
      };

      // Convert string parameters to appropriate types
      if (criteria.minAmount) {
        criteria.minAmount = parseFloat(criteria.minAmount as string);
      }
      
      if (criteria.maxAmount) {
        criteria.maxAmount = parseFloat(criteria.maxAmount as string);
      }
      
      if (criteria.startDate) {
        criteria.startDate = new Date(criteria.startDate as string);
      }
      
      if (criteria.endDate) {
        criteria.endDate = new Date(criteria.endDate as string);
      }
      
      if (criteria.limit) {
        criteria.limit = parseInt(criteria.limit as string);
      }
      
      if (criteria.offset) {
        criteria.offset = parseInt(criteria.offset as string);
      }

      // Handle array parameters
      if (criteria.status && typeof criteria.status === 'string') {
        criteria.status = (criteria.status as string).split(',') as ExpenseStatus[];
      }
      
      if (criteria.paymentMethod && typeof criteria.paymentMethod === 'string') {
        criteria.paymentMethod = (criteria.paymentMethod as string).split(',');
      }
      
      if (criteria.tags && typeof criteria.tags === 'string') {
        criteria.tags = (criteria.tags as string).split(',');
      }

      // Handle boolean parameters
      if (criteria.isBillable !== undefined) {
        criteria.isBillable = criteria.isBillable === 'true';
      }
      
      if (criteria.hasReceipts !== undefined) {
        criteria.hasReceipts = criteria.hasReceipts === 'true';
      }
      
      if (criteria.isReimbursable !== undefined) {
        criteria.isReimbursable = criteria.isReimbursable === 'true';
      }

      const result = await this.expenseService.searchExpenses(criteria, userId);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error searching expenses:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to search expenses'
      });
    }
  }

  async deleteExpense(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { reason } = req.body;
      const { organizationId, userId } = req.user as any;

      await this.expenseService.deleteExpense(expenseId, organizationId, userId, reason);

      res.json({
        success: true,
        message: 'Expense deleted successfully'
      });

    } catch (error) {
      console.error('Error deleting expense:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Expense not found'
        });
      } else if (error.message.includes('cannot be deleted') || error.message.includes('Insufficient permissions')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to delete expense'
        });
      }
    }
  }

  async bulkOperations(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const operation: BulkExpenseOperation = req.body;

      // Validate operation
      if (!operation.expenseIds || !Array.isArray(operation.expenseIds) || operation.expenseIds.length === 0) {
        res.status(400).json({
          success: false,
          error: 'expenseIds must be a non-empty array'
        });
        return;
      }

      if (!operation.operation) {
        res.status(400).json({
          success: false,
          error: 'operation is required'
        });
        return;
      }

      const validOperations = ['UPDATE', 'DELETE', 'APPROVE', 'REJECT', 'SUBMIT', 'RECALL'];
      if (!validOperations.includes(operation.operation)) {
        res.status(400).json({
          success: false,
          error: `Invalid operation. Must be one of: ${validOperations.join(', ')}`
        });
        return;
      }

      // Limit bulk operations to reasonable size
      if (operation.expenseIds.length > 100) {
        res.status(400).json({
          success: false,
          error: 'Bulk operations are limited to 100 expenses at a time'
        });
        return;
      }

      // Convert date strings in update data if needed
      if (operation.updateData && operation.updateData.expenseDate && typeof operation.updateData.expenseDate === 'string') {
        operation.updateData.expenseDate = new Date(operation.updateData.expenseDate);
      }

      const result = await this.expenseService.bulkOperations(operation, organizationId, userId);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error performing bulk operations:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to perform bulk operations'
      });
    }
  }

  async updateExpenseStatus(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { status, notes } = req.body;
      const { organizationId, userId } = req.user as any;

      if (!status) {
        res.status(400).json({
          success: false,
          error: 'Status is required'
        });
        return;
      }

      // Validate status
      const validStatuses = Object.values(ExpenseStatus);
      if (!validStatuses.includes(status)) {
        res.status(400).json({
          success: false,
          error: `Invalid status. Must be one of: ${validStatuses.join(', ')}`
        });
        return;
      }

      const expense = await this.expenseService.updateExpenseStatus(
        expenseId,
        status,
        userId,
        organizationId,
        notes
      );

      res.json({
        success: true,
        data: expense
      });

    } catch (error) {
      console.error('Error updating expense status:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Expense not found'
        });
      } else if (error.message.includes('Invalid status transition') || error.message.includes('Insufficient permissions')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to update expense status'
        });
      }
    }
  }

  async getExpenseHistory(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { organizationId, userId } = req.user as any;

      // First verify user can access this expense
      const expense = await this.expenseService.getExpense(expenseId, organizationId, userId);
      
      if (!expense) {
        res.status(404).json({
          success: false,
          error: 'Expense not found'
        });
        return;
      }

      // Get audit history for this expense
      // This would typically come from the audit log service
      const history = [
        {
          timestamp: expense.createdAt,
          action: 'EXPENSE_CREATED',
          performedBy: expense.createdBy,
          details: {
            status: 'DRAFT',
            amount: expense.baseAmount,
            merchant: expense.merchantName
          }
        }
      ];

      if (expense.submittedAt) {
        history.push({
          timestamp: expense.submittedAt,
          action: 'EXPENSE_SUBMITTED',
          performedBy: expense.employeeId,
          details: {
            status: 'SUBMITTED'
          }
        });
      }

      if (expense.approvedAt) {
        history.push({
          timestamp: expense.approvedAt,
          action: 'EXPENSE_APPROVED',
          performedBy: expense.approvedBy || 'system',
          details: {
            status: 'APPROVED'
          }
        });
      }

      if (expense.rejectedAt) {
        history.push({
          timestamp: expense.rejectedAt,
          action: 'EXPENSE_REJECTED',
          performedBy: expense.rejectedBy || 'system',
          details: {
            status: 'REJECTED',
            reason: expense.rejectionReason
          }
        });
      }

      // Sort by timestamp
      history.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

      res.json({
        success: true,
        data: {
          expenseId,
          history
        }
      });

    } catch (error) {
      console.error('Error getting expense history:', error);
      
      if (error.message.includes('Insufficient permissions')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to retrieve expense history'
        });
      }
    }
  }

  async getExpenseStatistics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { timeframe = 'month', employeeId } = req.query;

      // Build search criteria for statistics
      const criteria: ExpenseSearchCriteria = {
        organizationId,
        employeeId: employeeId as string || undefined
      };

      // Set date range based on timeframe
      const now = new Date();
      const startDate = new Date();
      
      switch (timeframe) {
        case 'week':
          startDate.setDate(now.getDate() - 7);
          break;
        case 'month':
          startDate.setMonth(now.getMonth() - 1);
          break;
        case 'quarter':
          startDate.setMonth(now.getMonth() - 3);
          break;
        case 'year':
          startDate.setFullYear(now.getFullYear() - 1);
          break;
        default:
          startDate.setMonth(now.getMonth() - 1);
      }

      criteria.startDate = startDate;
      criteria.endDate = now;
      criteria.limit = 10000; // Get all expenses for statistics

      const result = await this.expenseService.searchExpenses(criteria, userId);
      const expenses = result.expenses;

      // Calculate statistics
      const statistics = {
        totalExpenses: expenses.length,
        totalAmount: expenses.reduce((sum, exp) => sum + exp.totalAmount, 0),
        averageAmount: expenses.length > 0 ? expenses.reduce((sum, exp) => sum + exp.totalAmount, 0) / expenses.length : 0,
        
        statusBreakdown: {
          draft: expenses.filter(e => e.status === ExpenseStatus.DRAFT).length,
          submitted: expenses.filter(e => e.status === ExpenseStatus.SUBMITTED).length,
          underReview: expenses.filter(e => e.status === ExpenseStatus.UNDER_REVIEW).length,
          approved: expenses.filter(e => e.status === ExpenseStatus.APPROVED).length,
          rejected: expenses.filter(e => e.status === ExpenseStatus.REJECTED).length,
          paid: expenses.filter(e => e.status === ExpenseStatus.PAID).length,
          cancelled: expenses.filter(e => e.status === ExpenseStatus.CANCELLED).length,
          flagged: expenses.filter(e => e.status === ExpenseStatus.FLAGGED).length
        },

        categoryBreakdown: expenses.reduce((acc, exp) => {
          const category = exp.categoryId || 'uncategorized';
          acc[category] = (acc[category] || 0) + exp.totalAmount;
          return acc;
        }, {} as Record<string, number>),

        paymentMethodBreakdown: expenses.reduce((acc, exp) => {
          const method = exp.paymentMethod || 'unknown';
          acc[method] = (acc[method] || 0) + 1;
          return acc;
        }, {} as Record<string, number>),

        monthlyTrend: this.calculateMonthlyTrend(expenses),
        
        reimbursableAmount: expenses
          .filter(e => e.isReimbursable && [ExpenseStatus.APPROVED, ExpenseStatus.PAID].includes(e.status))
          .reduce((sum, exp) => sum + exp.totalAmount, 0),

        pendingApprovalAmount: expenses
          .filter(e => [ExpenseStatus.SUBMITTED, ExpenseStatus.UNDER_REVIEW].includes(e.status))
          .reduce((sum, exp) => sum + exp.totalAmount, 0)
      };

      res.json({
        success: true,
        data: {
          timeframe,
          period: {
            startDate,
            endDate: now
          },
          statistics
        }
      });

    } catch (error) {
      console.error('Error getting expense statistics:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to retrieve expense statistics'
      });
    }
  }

  private calculateMonthlyTrend(expenses: any[]): Array<{ month: string; amount: number; count: number }> {
    const monthlyData = new Map<string, { amount: number; count: number }>();
    
    expenses.forEach(expense => {
      const monthKey = expense.expenseDate.toISOString().substring(0, 7); // YYYY-MM format
      const existing = monthlyData.get(monthKey) || { amount: 0, count: 0 };
      existing.amount += expense.totalAmount;
      existing.count += 1;
      monthlyData.set(monthKey, existing);
    });

    return Array.from(monthlyData.entries())
      .map(([month, data]) => ({ month, ...data }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }
}
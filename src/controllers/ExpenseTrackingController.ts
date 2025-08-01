import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ExpenseTrackingService, ExpenseFilters } from '../services/ExpenseTrackingService';

export class ExpenseTrackingController {
  private expenseTrackingService: ExpenseTrackingService;

  constructor(private em: EntityManager) {
    this.expenseTrackingService = new ExpenseTrackingService(em);
  }

  /**
   * Expense Category Management
   */

  async createCategory(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const categoryData = req.body;
      const createdBy = req.user?.id || 'system';

      const category = await this.expenseTrackingService.createCategory(
        { ...categoryData, organizationId },
        createdBy
      );

      res.status(201).json({
        success: true,
        data: category,
        message: 'Expense category created successfully'
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to create expense category'
      });
    }
  }

  async updateCategory(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, categoryId } = req.params;
      const updates = req.body;
      const updatedBy = req.user?.id || 'system';

      const category = await this.expenseTrackingService.updateCategory(
        categoryId,
        organizationId,
        updates,
        updatedBy
      );

      res.json({
        success: true,
        data: category,
        message: 'Expense category updated successfully'
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to update expense category'
      });
    }
  }

  async getCategories(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { includeInactive } = req.query;

      const categories = await this.expenseTrackingService.getCategories(
        organizationId,
        includeInactive === 'true'
      );

      res.json({
        success: true,
        data: categories,
        message: 'Expense categories retrieved successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve expense categories'
      });
    }
  }

  async getCategoryHierarchy(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const hierarchy = await this.expenseTrackingService.getCategoryHierarchy(organizationId);

      res.json({
        success: true,
        data: hierarchy,
        message: 'Category hierarchy retrieved successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve category hierarchy'
      });
    }
  }

  /**
   * Expense Management
   */

  async createExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const expenseData = req.body;
      const createdBy = req.user?.id || 'system';

      const expense = await this.expenseTrackingService.createExpense(
        { ...expenseData, organizationId },
        createdBy
      );

      res.status(201).json({
        success: true,
        data: expense,
        message: 'Expense created successfully'
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to create expense'
      });
    }
  }

  async updateExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, expenseId } = req.params;
      const updates = req.body;
      const updatedBy = req.user?.id || 'system';

      const expense = await this.expenseTrackingService.updateExpense(
        expenseId,
        organizationId,
        updates,
        updatedBy
      );

      res.json({
        success: true,
        data: expense,
        message: 'Expense updated successfully'
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to update expense'
      });
    }
  }

  async getExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, expenseId } = req.params;

      const expense = await this.expenseTrackingService.getExpense(expenseId, organizationId);

      if (!expense) {
        res.status(404).json({
          success: false,
          message: 'Expense not found'
        });
        return;
      }

      res.json({
        success: true,
        data: expense,
        message: 'Expense retrieved successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve expense'
      });
    }
  }

  async getExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        employeeId,
        categoryId,
        status,
        startDate,
        endDate,
        minAmount,
        maxAmount,
        currency,
        isBillable,
        hasViolations,
        clientId,
        projectId,
        tags,
        searchTerm,
        page = '1',
        limit = '20'
      } = req.query;

      const filters: ExpenseFilters = {
        organizationId,
        ...(employeeId && { employeeId: employeeId as string }),
        ...(categoryId && { categoryId: categoryId as string }),
        ...(status && { status: Array.isArray(status) ? status as string[] : [status as string] }),
        ...(startDate && { startDate: new Date(startDate as string) }),
        ...(endDate && { endDate: new Date(endDate as string) }),
        ...(minAmount && { minAmount: parseFloat(minAmount as string) }),
        ...(maxAmount && { maxAmount: parseFloat(maxAmount as string) }),
        ...(currency && { currency: currency as string }),
        ...(isBillable !== undefined && { isBillable: isBillable === 'true' }),
        ...(hasViolations !== undefined && { hasViolations: hasViolations === 'true' }),
        ...(clientId && { clientId: clientId as string }),
        ...(projectId && { projectId: projectId as string }),
        ...(tags && { tags: Array.isArray(tags) ? tags as string[] : [tags as string] }),
        ...(searchTerm && { searchTerm: searchTerm as string })
      };

      const pagination = {
        page: parseInt(page as string),
        limit: parseInt(limit as string)
      };

      const result = await this.expenseTrackingService.getExpenses(filters, pagination);

      res.json({
        success: true,
        data: result,
        message: 'Expenses retrieved successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve expenses'
      });
    }
  }

  async deleteExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, expenseId } = req.params;
      const deletedBy = req.user?.id || 'system';

      await this.expenseTrackingService.deleteExpense(expenseId, organizationId, deletedBy);

      res.json({
        success: true,
        message: 'Expense deleted successfully'
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to delete expense'
      });
    }
  }

  async submitExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, expenseId } = req.params;
      const submittedBy = req.user?.id || 'system';

      const expense = await this.expenseTrackingService.submitExpense(
        expenseId,
        organizationId,
        submittedBy
      );

      res.json({
        success: true,
        data: expense,
        message: 'Expense submitted successfully'
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to submit expense'
      });
    }
  }

  /**
   * Expense Analytics and Reporting
   */

  async getExpenseSummary(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        employeeId,
        categoryId,
        status,
        startDate,
        endDate,
        minAmount,
        maxAmount,
        currency,
        isBillable,
        hasViolations,
        clientId,
        projectId,
        tags,
        searchTerm,
        period = 'month'
      } = req.query;

      const filters: Partial<ExpenseFilters> = {
        ...(employeeId && { employeeId: employeeId as string }),
        ...(categoryId && { categoryId: categoryId as string }),
        ...(status && { status: Array.isArray(status) ? status as string[] : [status as string] }),
        ...(startDate && { startDate: new Date(startDate as string) }),
        ...(endDate && { endDate: new Date(endDate as string) }),
        ...(minAmount && { minAmount: parseFloat(minAmount as string) }),
        ...(maxAmount && { maxAmount: parseFloat(maxAmount as string) }),
        ...(currency && { currency: currency as string }),
        ...(isBillable !== undefined && { isBillable: isBillable === 'true' }),
        ...(hasViolations !== undefined && { hasViolations: hasViolations === 'true' }),
        ...(clientId && { clientId: clientId as string }),
        ...(projectId && { projectId: projectId as string }),
        ...(tags && { tags: Array.isArray(tags) ? tags as string[] : [tags as string] }),
        ...(searchTerm && { searchTerm: searchTerm as string })
      };

      const summary = await this.expenseTrackingService.getExpenseSummary(
        organizationId,
        filters,
        period as 'month' | 'quarter' | 'year'
      );

      res.json({
        success: true,
        data: summary,
        message: 'Expense summary retrieved successfully'
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve expense summary'
      });
    }
  }

  /**
   * Bulk Operations
   */

  async bulkCreateExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { expenses } = req.body;
      const createdBy = req.user?.id || 'system';

      if (!Array.isArray(expenses) || expenses.length === 0) {
        res.status(400).json({
          success: false,
          message: 'Expenses array is required and cannot be empty'
        });
        return;
      }

      const results = [];
      const errors = [];

      for (let i = 0; i < expenses.length; i++) {
        try {
          const expense = await this.expenseTrackingService.createExpense(
            { ...expenses[i], organizationId },
            createdBy
          );
          results.push({ index: i, expense, success: true });
        } catch (error) {
          errors.push({ index: i, error: error.message, success: false });
        }
      }

      res.status(201).json({
        success: true,
        data: {
          created: results,
          errors: errors,
          summary: {
            total: expenses.length,
            successful: results.length,
            failed: errors.length
          }
        },
        message: `Bulk expense creation completed: ${results.length} successful, ${errors.length} failed`
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to process bulk expense creation'
      });
    }
  }

  async bulkUpdateExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { updates } = req.body;
      const updatedBy = req.user?.id || 'system';

      if (!Array.isArray(updates) || updates.length === 0) {
        res.status(400).json({
          success: false,
          message: 'Updates array is required and cannot be empty'
        });
        return;
      }

      const results = [];
      const errors = [];

      for (let i = 0; i < updates.length; i++) {
        const { expenseId, data } = updates[i];
        try {
          const expense = await this.expenseTrackingService.updateExpense(
            expenseId,
            organizationId,
            data,
            updatedBy
          );
          results.push({ index: i, expenseId, expense, success: true });
        } catch (error) {
          errors.push({ index: i, expenseId, error: error.message, success: false });
        }
      }

      res.json({
        success: true,
        data: {
          updated: results,
          errors: errors,
          summary: {
            total: updates.length,
            successful: results.length,
            failed: errors.length
          }
        },
        message: `Bulk expense update completed: ${results.length} successful, ${errors.length} failed`
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to process bulk expense update'
      });
    }
  }

  async bulkSubmitExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { expenseIds } = req.body;
      const submittedBy = req.user?.id || 'system';

      if (!Array.isArray(expenseIds) || expenseIds.length === 0) {
        res.status(400).json({
          success: false,
          message: 'Expense IDs array is required and cannot be empty'
        });
        return;
      }

      const results = [];
      const errors = [];

      for (let i = 0; i < expenseIds.length; i++) {
        const expenseId = expenseIds[i];
        try {
          const expense = await this.expenseTrackingService.submitExpense(
            expenseId,
            organizationId,
            submittedBy
          );
          results.push({ index: i, expenseId, expense, success: true });
        } catch (error) {
          errors.push({ index: i, expenseId, error: error.message, success: false });
        }
      }

      res.json({
        success: true,
        data: {
          submitted: results,
          errors: errors,
          summary: {
            total: expenseIds.length,
            successful: results.length,
            failed: errors.length
          }
        },
        message: `Bulk expense submission completed: ${results.length} successful, ${errors.length} failed`
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to process bulk expense submission'
      });
    }
  }
}
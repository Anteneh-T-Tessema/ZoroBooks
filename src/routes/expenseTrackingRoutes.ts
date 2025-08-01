import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ExpenseTrackingController } from '../controllers/ExpenseTrackingController';

export function createExpenseTrackingRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new ExpenseTrackingController(em);

  /**
   * Expense Category Routes
   */

  // Create expense category
  router.post('/organizations/:organizationId/expense-categories', 
    controller.createCategory.bind(controller)
  );

  // Update expense category
  router.put('/organizations/:organizationId/expense-categories/:categoryId', 
    controller.updateCategory.bind(controller)
  );

  // Get expense categories
  router.get('/organizations/:organizationId/expense-categories', 
    controller.getCategories.bind(controller)
  );

  // Get category hierarchy
  router.get('/organizations/:organizationId/expense-categories/hierarchy', 
    controller.getCategoryHierarchy.bind(controller)
  );

  /**
   * Expense Management Routes
   */

  // Create expense
  router.post('/organizations/:organizationId/expenses', 
    controller.createExpense.bind(controller)
  );

  // Update expense
  router.put('/organizations/:organizationId/expenses/:expenseId', 
    controller.updateExpense.bind(controller)
  );

  // Get single expense
  router.get('/organizations/:organizationId/expenses/:expenseId', 
    controller.getExpense.bind(controller)
  );

  // Get expenses with filtering and pagination
  router.get('/organizations/:organizationId/expenses', 
    controller.getExpenses.bind(controller)
  );

  // Delete expense
  router.delete('/organizations/:organizationId/expenses/:expenseId', 
    controller.deleteExpense.bind(controller)
  );

  // Submit expense for approval
  router.post('/organizations/:organizationId/expenses/:expenseId/submit', 
    controller.submitExpense.bind(controller)
  );

  /**
   * Expense Analytics and Reporting Routes
   */

  // Get expense summary and analytics
  router.get('/organizations/:organizationId/expenses/analytics/summary', 
    controller.getExpenseSummary.bind(controller)
  );

  /**
   * Bulk Operations Routes
   */

  // Bulk create expenses
  router.post('/organizations/:organizationId/expenses/bulk/create', 
    controller.bulkCreateExpenses.bind(controller)
  );

  // Bulk update expenses
  router.put('/organizations/:organizationId/expenses/bulk/update', 
    controller.bulkUpdateExpenses.bind(controller)
  );

  // Bulk submit expenses
  router.post('/organizations/:organizationId/expenses/bulk/submit', 
    controller.bulkSubmitExpenses.bind(controller)
  );

  return router;
}

export default createExpenseTrackingRoutes;
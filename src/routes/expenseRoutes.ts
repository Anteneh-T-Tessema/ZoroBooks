import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ExpenseController } from '../controllers/ExpenseController';

export function createExpenseRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new ExpenseController(em);

  // Create a new expense
  router.post('/', 
    controller.createExpense.bind(controller)
  );

  // Get expense statistics and analytics
  router.get('/statistics', 
    controller.getExpenseStatistics.bind(controller)
  );

  // Search/list expenses with filtering and pagination
  router.get('/', 
    controller.searchExpenses.bind(controller)
  );

  // Bulk operations on multiple expenses
  router.post('/bulk', 
    controller.bulkOperations.bind(controller)
  );

  // Get a specific expense by ID
  router.get('/:expenseId', 
    controller.getExpense.bind(controller)
  );

  // Update a specific expense
  router.put('/:expenseId', 
    controller.updateExpense.bind(controller)
  );

  // Delete a specific expense (soft delete)
  router.delete('/:expenseId', 
    controller.deleteExpense.bind(controller)
  );

  // Update expense status (submit, approve, reject, etc.)
  router.patch('/:expenseId/status', 
    controller.updateExpenseStatus.bind(controller)
  );

  // Get expense history/audit trail
  router.get('/:expenseId/history', 
    controller.getExpenseHistory.bind(controller)
  );

  return router;
}
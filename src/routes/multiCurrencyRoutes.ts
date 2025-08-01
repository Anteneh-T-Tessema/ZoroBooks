import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MultiCurrencyController } from '../controllers/MultiCurrencyController';

export function createMultiCurrencyRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new MultiCurrencyController(em);

  // Currency conversion
  router.post('/convert', 
    controller.convertCurrency.bind(controller)
  );

  // Convert specific expense amount
  router.post('/expenses/:expenseId/convert', 
    controller.convertExpenseAmount.bind(controller)
  );

  // Batch convert multiple expenses
  router.post('/expenses/batch-convert', 
    controller.batchConvertExpenses.bind(controller)
  );

  // Exchange rate management
  router.post('/exchange-rates/update', 
    controller.updateExchangeRates.bind(controller)
  );

  router.get('/exchange-rates/current', 
    controller.getCurrentExchangeRates.bind(controller)
  );

  // Currency information
  router.get('/currencies', 
    controller.getSupportedCurrencies.bind(controller)
  );

  // Reporting and analytics
  router.get('/reports/gain-loss', 
    controller.getCurrencyGainLossReport.bind(controller)
  );

  router.get('/analytics', 
    controller.getCurrencyAnalytics.bind(controller)
  );

  // Conversion history
  router.get('/conversions/history', 
    controller.getConversionHistory.bind(controller)
  );

  return router;
}
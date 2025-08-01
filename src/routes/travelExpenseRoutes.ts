import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { TravelExpenseIntegrationController } from '../controllers/TravelExpenseIntegrationController';

export function createTravelExpenseRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new TravelExpenseIntegrationController(em);

  // Travel Expense Routes
  router.post('/expenses', async (req, res) => {
    await controller.createTravelExpense(req, res);
  });

  router.get('/expenses', async (req, res) => {
    await controller.getTravelExpenses(req, res);
  });

  router.get('/expenses/:expenseId', async (req, res) => {
    await controller.getTravelExpense(req, res);
  });

  router.put('/expenses/:expenseId', async (req, res) => {
    await controller.updateTravelExpense(req, res);
  });

  router.delete('/expenses/:expenseId', async (req, res) => {
    await controller.deleteTravelExpense(req, res);
  });

  // Travel Trip Routes
  router.post('/trips', async (req, res) => {
    await controller.createTravelTrip(req, res);
  });

  router.get('/trips', async (req, res) => {
    await controller.getTravelTrips(req, res);
  });

  router.get('/trips/:tripId', async (req, res) => {
    await controller.getTravelTrip(req, res);
  });

  // Categorization and Analysis Routes
  router.post('/expenses/categorize', async (req, res) => {
    await controller.categorizeTravelExpense(req, res);
  });

  router.post('/expenses/per-diem/calculate', async (req, res) => {
    await controller.calculatePerDiem(req, res);
  });

  router.post('/expenses/policy/check', async (req, res) => {
    await controller.checkPolicyCompliance(req, res);
  });

  // Analytics Routes
  router.get('/analytics', async (req, res) => {
    await controller.getTravelAnalytics(req, res);
  });

  return router;
}
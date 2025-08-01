import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MileageRateManagementController } from '../controllers/MileageRateManagementController';

export function createMileageRateRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new MileageRateManagementController(em);

  // Create a new mileage rate
  router.post('/', async (req, res) => {
    await controller.createMileageRate(req, res);
  });

  // Get all mileage rates with optional filters
  router.get('/', async (req, res) => {
    await controller.getMileageRates(req, res);
  });

  // Get a specific mileage rate
  router.get('/:rateId', async (req, res) => {
    await controller.getMileageRate(req, res);
  });

  // Update a mileage rate
  router.put('/:rateId', async (req, res) => {
    await controller.updateMileageRate(req, res);
  });

  // Delete (deactivate) a mileage rate
  router.delete('/:rateId', async (req, res) => {
    await controller.deleteMileageRate(req, res);
  });

  // Calculate mileage rate for a trip
  router.post('/calculate', async (req, res) => {
    await controller.calculateMileageRate(req, res);
  });

  // Bulk update rates
  router.post('/bulk-update', async (req, res) => {
    await controller.bulkUpdateRates(req, res);
  });

  // Get rate comparison analysis
  router.get('/analysis/comparison', async (req, res) => {
    await controller.getRateComparisonAnalysis(req, res);
  });

  // Get rate audit report
  router.get('/reports/audit', async (req, res) => {
    await controller.getRateAuditReport(req, res);
  });

  return router;
}
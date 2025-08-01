import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ReceiptValidationController } from '../controllers/ReceiptValidationController';

export function createReceiptValidationRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new ReceiptValidationController(em);

  /**
   * Receipt Validation Routes
   */

  // Validate receipt data
  router.post('/organizations/:organizationId/receipts/:receiptId/validate',
    controller.validateReceipt.bind(controller)
  );

  // Detect duplicate receipts
  router.post('/organizations/:organizationId/receipts/:receiptId/detect-duplicates',
    controller.detectDuplicates.bind(controller)
  );

  /**
   * Correction Session Routes
   */

  // Start correction session
  router.post('/organizations/:organizationId/receipts/:receiptId/correction-session',
    controller.startCorrectionSession.bind(controller)
  );

  // Get correction session
  router.get('/correction-sessions/:sessionId',
    controller.getCorrectionSession.bind(controller)
  );

  // Apply correction suggestion
  router.post('/correction-sessions/:sessionId/suggestions/:suggestionId/apply',
    controller.applySuggestion.bind(controller)
  );

  // Apply manual correction
  router.post('/correction-sessions/:sessionId/manual-correction',
    controller.applyManualCorrection.bind(controller)
  );

  // Complete correction session
  router.post('/correction-sessions/:sessionId/complete',
    controller.completeCorrectionSession.bind(controller)
  );

  /**
   * Validation Rules Routes
   */

  // Get validation rules
  router.get('/organizations/:organizationId/validation-rules',
    controller.getValidationRules.bind(controller)
  );

  // Create validation rule
  router.post('/organizations/:organizationId/validation-rules',
    controller.createValidationRule.bind(controller)
  );

  /**
   * Analytics Routes
   */

  // Get validation analytics
  router.get('/organizations/:organizationId/validation/analytics',
    controller.getValidationAnalytics.bind(controller)
  );

  return router;
}

export default createReceiptValidationRoutes;
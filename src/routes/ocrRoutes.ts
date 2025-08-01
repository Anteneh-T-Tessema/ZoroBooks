import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { OCRController } from '../controllers/OCRController';

export function createOCRRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new OCRController(em);

  /**
   * Receipt Processing Routes
   */

  // Process single receipt
  router.post('/organizations/:organizationId/receipts/:receiptId/process',
    controller.processReceipt.bind(controller)
  );

  // Batch process multiple receipts
  router.post('/organizations/:organizationId/receipts/batch-process',
    controller.batchProcessReceipts.bind(controller)
  );

  // Retry failed processing
  router.post('/organizations/:organizationId/receipts/:receiptId/retry-process',
    controller.retryProcessing.bind(controller)
  );

  /**
   * Processing Status Routes
   */

  // Get processing status by queue ID
  router.get('/organizations/:organizationId/ocr/processing/:queueId/status',
    controller.getProcessingStatus.bind(controller)
  );

  // Get overall queue status
  router.get('/organizations/:organizationId/ocr/queue/status',
    controller.getQueueStatus.bind(controller)
  );

  /**
   * OCR Configuration Routes
   */

  // Get OCR provider capabilities
  router.get('/organizations/:organizationId/ocr/capabilities',
    controller.getOCRCapabilities.bind(controller)
  );

  /**
   * Analytics Routes
   */

  // Get OCR processing analytics
  router.get('/organizations/:organizationId/ocr/analytics',
    controller.getProcessingAnalytics.bind(controller)
  );

  return router;
}

export default createOCRRoutes;
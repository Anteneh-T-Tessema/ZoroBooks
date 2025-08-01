import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ReceiptController } from '../controllers/ReceiptController';

export function createReceiptRoutes(em: EntityManager): Router {
  const router = Router();
  const controller = new ReceiptController(em);

  /**
   * Receipt Upload Routes
   */

  // Upload single receipt
  router.post('/organizations/:organizationId/receipts/upload',
    controller.uploadSingle,
    controller.uploadReceipt.bind(controller)
  );

  // Upload multiple receipts
  router.post('/organizations/:organizationId/receipts/bulk-upload',
    controller.uploadMultiple,
    controller.uploadMultipleReceipts.bind(controller)
  );

  /**
   * Receipt Management Routes
   */

  // Get single receipt
  router.get('/organizations/:organizationId/receipts/:receiptId',
    controller.getReceipt.bind(controller)
  );

  // Get receipts for specific expense
  router.get('/organizations/:organizationId/expenses/:expenseId/receipts',
    controller.getReceiptsForExpense.bind(controller)
  );

  // Delete receipt
  router.delete('/organizations/:organizationId/receipts/:receiptId',
    controller.deleteReceipt.bind(controller)
  );

  // Update receipt status
  router.put('/organizations/:organizationId/receipts/:receiptId/status',
    controller.updateReceiptStatus.bind(controller)
  );

  /**
   * Receipt Image Routes
   */

  // Get receipt image (original, thumbnail, or compressed)
  router.get('/organizations/:organizationId/receipts/:receiptId/image',
    controller.getReceiptImage.bind(controller)
  );

  /**
   * Receipt Analytics Routes
   */

  // Get receipt analytics and statistics
  router.get('/organizations/:organizationId/receipts/analytics/summary',
    controller.getReceiptAnalytics.bind(controller)
  );

  return router;
}

export default createReceiptRoutes;
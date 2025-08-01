import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { InvoiceAnalyticsController } from '../controllers/InvoiceAnalyticsController';
import { authenticateToken } from '../middleware/auth';
import { validateOrganizationAccess } from '../middleware/organizationAccess';

export function createInvoiceAnalyticsRoutes(em: EntityManager): Router {
  const router = Router();
  const analyticsController = new InvoiceAnalyticsController(em);

  // Apply authentication and organization access middleware to all routes
  router.use(authenticateToken);
  router.use(validateOrganizationAccess);

/**
 * @swagger
 * /api/v1/analytics/dashboard:
 *   get:
 *     summary: Get comprehensive dashboard summary
 *     tags: [Invoice Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Start date for analytics period
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: End date for analytics period
 *       - in: query
 *         name: customerId
 *         schema:
 *           type: string
 *         description: Filter by specific customer
 *       - in: query
 *         name: currency
 *         schema:
 *           type: string
 *         description: Filter by currency
 *     responses:
 *       200:
 *         description: Dashboard summary retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     statusSummary:
 *                       $ref: '#/components/schemas/InvoiceStatusSummary'
 *                     salesMetrics:
 *                       $ref: '#/components/schemas/SalesPerformanceMetrics'
 *                     topCustomers:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/CustomerPaymentBehavior'
 *                     cashFlowForecast:
 *                       type: array
 *                       items:
 *                         $ref: '#/components/schemas/CashFlowForecast'
 *                     generatedAt:
 *                       type: string
 *                       format: date-time
 */
router.get('/dashboard', analyticsController.getDashboardSummary.bind(analyticsController));

/**
 * @swagger
 * /api/v1/analytics/status-summary:
 *   get:
 *     summary: Get invoice status summary
 *     tags: [Invoice Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: customerId
 *         schema:
 *           type: string
 *       - in: query
 *         name: currency
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Invoice status summary retrieved successfully
 */
router.get('/status-summary', analyticsController.getInvoiceStatusSummary.bind(analyticsController));

/**
 * @swagger
 * /api/v1/analytics/sales-performance:
 *   get:
 *     summary: Get sales performance metrics
 *     tags: [Invoice Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: customerId
 *         schema:
 *           type: string
 *       - in: query
 *         name: currency
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Sales performance metrics retrieved successfully
 */
router.get('/sales-performance', analyticsController.getSalesPerformanceMetrics.bind(analyticsController));

/**
 * @swagger
 * /api/v1/analytics/customer-behavior:
 *   get:
 *     summary: Get customer payment behavior analysis
 *     tags: [Invoice Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: customerId
 *         schema:
 *           type: string
 *       - in: query
 *         name: currency
 *         schema:
 *           type: string
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 *         description: Maximum number of customers to return
 *     responses:
 *       200:
 *         description: Customer payment behavior retrieved successfully
 */
router.get('/customer-behavior', analyticsController.getCustomerPaymentBehavior.bind(analyticsController));

/**
 * @swagger
 * /api/v1/analytics/cash-flow-forecast:
 *   get:
 *     summary: Get cash flow forecast based on invoices
 *     tags: [Invoice Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: customerId
 *         schema:
 *           type: string
 *       - in: query
 *         name: currency
 *         schema:
 *           type: string
 *       - in: query
 *         name: days
 *         schema:
 *           type: integer
 *           default: 90
 *           minimum: 1
 *           maximum: 365
 *         description: Number of days to forecast
 *     responses:
 *       200:
 *         description: Cash flow forecast retrieved successfully
 */
router.get('/cash-flow-forecast', analyticsController.getCashFlowForecast.bind(analyticsController));

/**
 * @swagger
 * /api/v1/analytics/realtime-metrics:
 *   get:
 *     summary: Get real-time invoice metrics
 *     tags: [Invoice Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: currency
 *         schema:
 *           type: string
 *         description: Filter by currency
 *     responses:
 *       200:
 *         description: Real-time metrics retrieved successfully
 */
router.get('/realtime-metrics', analyticsController.getRealtimeMetrics.bind(analyticsController));

/**
 * @swagger
 * /api/v1/analytics/top-customers:
 *   get:
 *     summary: Get top customers by revenue
 *     tags: [Invoice Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: currency
 *         schema:
 *           type: string
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *         description: Number of top customers to return
 *     responses:
 *       200:
 *         description: Top customers retrieved successfully
 */
router.get('/top-customers', analyticsController.getTopCustomersByRevenue.bind(analyticsController));

/**
 * @swagger
 * /api/v1/analytics/high-risk-customers:
 *   get:
 *     summary: Get high-risk customers with overdue payments
 *     tags: [Invoice Analytics]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *       - in: query
 *         name: currency
 *         schema:
 *           type: string
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 20
 *         description: Number of high-risk customers to return
 *     responses:
 *       200:
 *         description: High-risk customers retrieved successfully
 */
router.get('/high-risk-customers', analyticsController.getHighRiskCustomers.bind(analyticsController));

  return router;
}
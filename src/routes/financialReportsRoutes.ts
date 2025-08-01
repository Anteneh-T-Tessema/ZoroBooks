import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { FinancialReportsController } from '../controllers/FinancialReportsController';
import { authenticateToken } from '../middleware/auth';
import { validateOrganizationAccess } from '../middleware/organizationAccess';

export function createFinancialReportsRoutes(em: EntityManager): Router {
  const router = Router();
  const reportsController = new FinancialReportsController(em);

  // Apply authentication and organization access middleware to all routes
  router.use(authenticateToken);
  router.use(validateOrganizationAccess);

  /**
   * @swagger
   * /api/v1/reports/aged-receivables:
   *   get:
   *     summary: Generate aged receivables report
   *     tags: [Financial Reports]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: startDate
   *         schema:
   *           type: string
   *           format: date
   *         description: Start date for report period
   *       - in: query
   *         name: endDate
   *         schema:
   *           type: string
   *           format: date
   *         description: End date for report period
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
   *         description: Aged receivables report generated successfully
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
   *                     summary:
   *                       type: object
   *                       properties:
   *                         totalCustomers:
   *                           type: number
   *                         totalOutstanding:
   *                           type: number
   *                         current:
   *                           type: number
   *                         days31to60:
   *                           type: number
   *                         days61to90:
   *                           type: number
   *                         over90Days:
   *                           type: number
   *                     customers:
   *                       type: array
   *                       items:
   *                         $ref: '#/components/schemas/AgedReceivablesReport'
   */
  router.get('/aged-receivables', reportsController.getAgedReceivablesReport.bind(reportsController));

  /**
   * @swagger
   * /api/v1/reports/sales-analysis:
   *   get:
   *     summary: Generate sales analysis report
   *     tags: [Financial Reports]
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
   *         name: status
   *         schema:
   *           type: string
   *         description: Comma-separated list of invoice statuses
   *     responses:
   *       200:
   *         description: Sales analysis report generated successfully
   */
  router.get('/sales-analysis', reportsController.getSalesAnalysisReport.bind(reportsController));

  /**
   * @swagger
   * /api/v1/reports/collection-efficiency:
   *   get:
   *     summary: Generate collection efficiency report
   *     tags: [Financial Reports]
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
   *     responses:
   *       200:
   *         description: Collection efficiency report generated successfully
   */
  router.get('/collection-efficiency', reportsController.getCollectionEfficiencyReport.bind(reportsController));

  /**
   * @swagger
   * /api/v1/reports/custom:
   *   get:
   *     summary: Generate custom report with flexible filtering and grouping
   *     tags: [Financial Reports]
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
   *         name: status
   *         schema:
   *           type: string
   *         description: Comma-separated list of invoice statuses
   *       - in: query
   *         name: groupBy
   *         schema:
   *           type: string
   *           enum: [customer, product, month, quarter, year]
   *         description: Group results by specified field
   *       - in: query
   *         name: sortBy
   *         schema:
   *           type: string
   *         description: Field to sort by
   *       - in: query
   *         name: sortOrder
   *         schema:
   *           type: string
   *           enum: [ASC, DESC]
   *           default: DESC
   *       - in: query
   *         name: limit
   *         schema:
   *           type: integer
   *           default: 1000
   *         description: Maximum number of results
   *     responses:
   *       200:
   *         description: Custom report generated successfully
   */
  router.get('/custom', reportsController.generateCustomReport.bind(reportsController));

  /**
   * @swagger
   * /api/v1/reports/export:
   *   post:
   *     summary: Export report in specified format
   *     tags: [Financial Reports]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - reportType
   *             properties:
   *               reportType:
   *                 type: string
   *                 enum: [aged-receivables, sales-analysis, collection-efficiency, custom]
   *               format:
   *                 type: string
   *                 enum: [PDF, EXCEL, CSV]
   *                 default: CSV
   *               includeCharts:
   *                 type: boolean
   *                 default: false
   *               filters:
   *                 type: object
   *                 properties:
   *                   startDate:
   *                     type: string
   *                     format: date
   *                   endDate:
   *                     type: string
   *                     format: date
   *                   customerId:
   *                     type: string
   *                   currency:
   *                     type: string
   *                   status:
   *                     type: string
   *                   groupBy:
   *                     type: string
   *                   sortBy:
   *                     type: string
   *                   sortOrder:
   *                     type: string
   *                   limit:
   *                     type: integer
   *     responses:
   *       200:
   *         description: Report exported successfully
   *         content:
   *           application/octet-stream:
   *             schema:
   *               type: string
   *               format: binary
   */
  router.post('/export', reportsController.exportReport.bind(reportsController));

  /**
   * @swagger
   * /api/v1/reports/templates:
   *   get:
   *     summary: Get available report templates
   *     tags: [Financial Reports]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Report templates retrieved successfully
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 success:
   *                   type: boolean
   *                 data:
   *                   type: array
   *                   items:
   *                     type: object
   *                     properties:
   *                       id:
   *                         type: string
   *                       name:
   *                         type: string
   *                       description:
   *                         type: string
   *                       type:
   *                         type: string
   *                       fields:
   *                         type: array
   *                         items:
   *                           type: string
   */
  router.get('/templates', reportsController.getReportTemplates.bind(reportsController));

  /**
   * @swagger
   * /api/v1/reports/schedules:
   *   get:
   *     summary: Get scheduled reports
   *     tags: [Financial Reports]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Scheduled reports retrieved successfully
   */
  router.get('/schedules', reportsController.getReportSchedules.bind(reportsController));

  return router;
}
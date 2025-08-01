import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MonitoringController } from '../controllers/MonitoringController';
import { authenticateToken } from '../middleware/auth';
import { AccessControlService } from '../services/AccessControlService';

export function createMonitoringRoutes(em: EntityManager): Router {
  const router = Router();
  const monitoringController = new MonitoringController(em);
  const accessControl = new AccessControlService(em);

  // Apply authentication to all monitoring routes
  router.use(authenticateToken);

  // Apply admin permission requirement for monitoring access
  router.use(accessControl.requirePermission('ADMIN', 'MONITORING'));

  /**
   * @swagger
   * /api/v1/monitoring/dashboard:
   *   get:
   *     summary: Get comprehensive monitoring dashboard
   *     tags: [Monitoring]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: timeRange
   *         schema:
   *           type: string
   *           enum: [5m, 15m, 30m, 1h, 6h, 12h, 24h, 7d, 30d]
   *           default: 1h
   *         description: Time range for dashboard data
   *     responses:
   *       200:
   *         description: Monitoring dashboard data retrieved successfully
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
   *                     timestamp:
   *                       type: string
   *                       format: date-time
   *                     timeRange:
   *                       type: string
   *                     overview:
   *                       type: object
   *                       properties:
   *                         uptime:
   *                           type: object
   *                           properties:
   *                             seconds:
   *                               type: number
   *                             formatted:
   *                               type: string
   *                         systemStatus:
   *                           type: string
   *                           enum: [HEALTHY, DEGRADED, UNHEALTHY]
   *                         activeAlerts:
   *                           type: number
   *                         criticalAlerts:
   *                           type: number
   *                     performance:
   *                       type: object
   *                       properties:
   *                         averageResponseTime:
   *                           type: number
   *                         requestsPerSecond:
   *                           type: number
   *                         errorRate:
   *                           type: number
   *                         cacheHitRate:
   *                           type: number
   *                         topSlowOperations:
   *                           type: array
   *                           items:
   *                             type: object
   *                             properties:
   *                               operation:
   *                                 type: string
   *                               averageDuration:
   *                                 type: number
   *                     system:
   *                       type: object
   *                       properties:
   *                         cpu:
   *                           type: object
   *                           properties:
   *                             usage:
   *                               type: number
   *                             loadAverage:
   *                               type: array
   *                               items:
   *                                 type: number
   *                         memory:
   *                           type: object
   *                           properties:
   *                             usage:
   *                               type: number
   *                             used:
   *                               type: string
   *                             total:
   *                               type: string
   *                         disk:
   *                           type: object
   *                           properties:
   *                             usage:
   *                               type: number
   *                             used:
   *                               type: string
   *                             total:
   *                               type: string
   *                     health:
   *                       type: object
   *                       properties:
   *                         summary:
   *                           type: object
   *                           properties:
   *                             healthy:
   *                               type: number
   *                             degraded:
   *                               type: number
   *                             unhealthy:
   *                               type: number
   *                             total:
   *                               type: number
   *                         services:
   *                           type: array
   *                           items:
   *                             type: object
   *                             properties:
   *                               name:
   *                                 type: string
   *                               status:
   *                                 type: string
   *                                 enum: [HEALTHY, DEGRADED, UNHEALTHY]
   *                               responseTime:
   *                                 type: number
   *                               lastCheck:
   *                                 type: string
   *                                 format: date-time
   *                               error:
   *                                 type: string
   *                     alerts:
   *                       type: object
   *                       properties:
   *                         active:
   *                           type: number
   *                         critical:
   *                           type: number
   *                         high:
   *                           type: number
   *                         medium:
   *                           type: number
   *                         low:
   *                           type: number
   *                         recent:
   *                           type: array
   *                           items:
   *                             $ref: '#/components/schemas/Alert'
   */
  router.get('/dashboard', monitoringController.getDashboard.bind(monitoringController));

  /**
   * @swagger
   * /api/v1/monitoring/metrics:
   *   get:
   *     summary: Get system metrics with optional filtering and aggregation
   *     tags: [Monitoring]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: timeRange
   *         schema:
   *           type: string
   *           default: 1h
   *         description: Time range for metrics (e.g., 5m, 1h, 24h, 7d)
   *       - in: query
   *         name: metric
   *         schema:
   *           type: string
   *           enum: [cpu_usage, memory_usage, disk_usage, response_time, error_rate, cache_hit_rate]
   *         description: Specific metric to retrieve
   *       - in: query
   *         name: aggregation
   *         schema:
   *           type: string
   *           enum: [avg, min, max, sum, count]
   *           default: avg
   *         description: Aggregation method for metrics
   *       - in: query
   *         name: interval
   *         schema:
   *           type: string
   *           default: 5m
   *         description: Aggregation interval (e.g., 1m, 5m, 1h)
   *     responses:
   *       200:
   *         description: Metrics retrieved successfully
   */
  router.get('/metrics', monitoringController.getMetrics.bind(monitoringController));

  /**
   * @swagger
   * /api/v1/monitoring/alerts:
   *   get:
   *     summary: Get system alerts with filtering options
   *     tags: [Monitoring]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: status
   *         schema:
   *           type: string
   *           enum: [all, active, resolved]
   *           default: all
   *         description: Filter alerts by status
   *       - in: query
   *         name: severity
   *         schema:
   *           type: string
   *           enum: [LOW, MEDIUM, HIGH, CRITICAL]
   *         description: Filter alerts by severity
   *       - in: query
   *         name: type
   *         schema:
   *           type: string
   *           enum: [PERFORMANCE, ERROR, SECURITY, BUSINESS, SYSTEM]
   *         description: Filter alerts by type
   *       - in: query
   *         name: since
   *         schema:
   *           type: string
   *           format: date-time
   *         description: Get alerts since this timestamp
   *       - in: query
   *         name: limit
   *         schema:
   *           type: integer
   *           default: 50
   *           maximum: 1000
   *         description: Maximum number of alerts to return
   *     responses:
   *       200:
   *         description: Alerts retrieved successfully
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
   *                     alerts:
   *                       type: array
   *                       items:
   *                         $ref: '#/components/schemas/Alert'
   *                     total:
   *                       type: number
   *                     filters:
   *                       type: object
   */
  router.get('/alerts', monitoringController.getAlerts.bind(monitoringController));

  /**
   * @swagger
   * /api/v1/monitoring/alerts/{alertId}/acknowledge:
   *   post:
   *     summary: Acknowledge an alert
   *     tags: [Monitoring]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: alertId
   *         required: true
   *         schema:
   *           type: string
   *         description: ID of the alert to acknowledge
   *     responses:
   *       200:
   *         description: Alert acknowledged successfully
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 success:
   *                   type: boolean
   *                 message:
   *                   type: string
   */
  router.post('/alerts/:alertId/acknowledge', monitoringController.acknowledgeAlert.bind(monitoringController));

  /**
   * @swagger
   * /api/v1/monitoring/health:
   *   get:
   *     summary: Get system health status
   *     tags: [Monitoring]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Health status retrieved successfully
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
   *                         overall:
   *                           type: string
   *                           enum: [HEALTHY, DEGRADED, UNHEALTHY]
   *                         healthy:
   *                           type: number
   *                         degraded:
   *                           type: number
   *                         unhealthy:
   *                           type: number
   *                         total:
   *                           type: number
   *                     services:
   *                       type: array
   *                       items:
   *                         type: object
   *                         properties:
   *                           name:
   *                             type: string
   *                           status:
   *                             type: string
   *                             enum: [HEALTHY, DEGRADED, UNHEALTHY]
   *                           responseTime:
   *                             type: number
   *                           lastCheck:
   *                             type: string
   *                             format: date-time
   *                           error:
   *                             type: string
   *                           details:
   *                             type: object
   *                     timestamp:
   *                       type: string
   *                       format: date-time
   */
  router.get('/health', monitoringController.getHealthStatus.bind(monitoringController));

  /**
   * @swagger
   * /api/v1/monitoring/performance:
   *   get:
   *     summary: Get comprehensive performance report
   *     tags: [Monitoring]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: timeRange
   *         schema:
   *           type: string
   *           default: 24h
   *         description: Time range for performance report
   *     responses:
   *       200:
   *         description: Performance report retrieved successfully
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
   *                     timeRange:
   *                       type: string
   *                     period:
   *                       type: object
   *                       properties:
   *                         since:
   *                           type: string
   *                           format: date-time
   *                         until:
   *                           type: string
   *                           format: date-time
   *                     summary:
   *                       type: object
   *                       properties:
   *                         totalRequests:
   *                           type: number
   *                         averageResponseTime:
   *                           type: number
   *                         p95ResponseTime:
   *                           type: number
   *                         p99ResponseTime:
   *                           type: number
   *                         slowestOperation:
   *                           type: string
   *                         averageMemoryUsage:
   *                           type: number
   *                         peakMemoryUsage:
   *                           type: number
   *                         averageCpuUsage:
   *                           type: number
   *                         peakCpuUsage:
   *                           type: number
   *                     responseTime:
   *                       type: object
   *                       properties:
   *                         min:
   *                           type: number
   *                         max:
   *                           type: number
   *                         average:
   *                           type: number
   *                         median:
   *                           type: number
   *                         p95:
   *                           type: number
   *                         p99:
   *                           type: number
   *                         stdDev:
   *                           type: number
   *                         trend:
   *                           type: string
   *                           enum: [increasing, decreasing, stable]
   *                     operations:
   *                       type: array
   *                       items:
   *                         type: object
   *                         properties:
   *                           operation:
   *                             type: string
   *                           count:
   *                             type: number
   *                           min:
   *                             type: number
   *                           max:
   *                             type: number
   *                           average:
   *                             type: number
   *                           median:
   *                             type: number
   *                           p95:
   *                             type: number
   *                           p99:
   *                             type: number
   *                     systemResources:
   *                       type: object
   *                       properties:
   *                         memory:
   *                           type: object
   *                           properties:
   *                             min:
   *                               type: number
   *                             max:
   *                               type: number
   *                             average:
   *                               type: number
   *                             trend:
   *                               type: string
   *                         cpu:
   *                           type: object
   *                           properties:
   *                             min:
   *                               type: number
   *                             max:
   *                               type: number
   *                             average:
   *                               type: number
   *                             trend:
   *                               type: string
   *                     recommendations:
   *                       type: array
   *                       items:
   *                         type: string
   */
  router.get('/performance', monitoringController.getPerformanceReport.bind(monitoringController));

  return router;
}

// Swagger schema definitions
/**
 * @swagger
 * components:
 *   schemas:
 *     Alert:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *         type:
 *           type: string
 *           enum: [PERFORMANCE, ERROR, SECURITY, BUSINESS, SYSTEM]
 *         severity:
 *           type: string
 *           enum: [LOW, MEDIUM, HIGH, CRITICAL]
 *         title:
 *           type: string
 *         description:
 *           type: string
 *         metric:
 *           type: string
 *         currentValue:
 *           type: number
 *         threshold:
 *           type: number
 *         timestamp:
 *           type: string
 *           format: date-time
 *         resolved:
 *           type: boolean
 *         resolvedAt:
 *           type: string
 *           format: date-time
 *         acknowledgedBy:
 *           type: string
 *         acknowledgedAt:
 *           type: string
 *           format: date-time
 */
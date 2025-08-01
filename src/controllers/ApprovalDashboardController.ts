import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ApprovalDashboardService } from '../services/ApprovalDashboardService';

// Extend Request interface to include user property
declare module 'express-serve-static-core' {
  interface Request {
    user?: {
      organizationId: string;
      userId: string;
      email?: string;
      roles?: string[];
    };
    sessionID?: string;
  }
}

export class ApprovalDashboardController {
  private dashboardService: ApprovalDashboardService;

  constructor(private em: EntityManager) {
    this.dashboardService = new ApprovalDashboardService(em);
  }

  async getDashboardMetrics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { period = '30' } = req.query;

      const days = parseInt(period as string);
      const endDate = new Date();
      const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);

      const metrics = await this.dashboardService.getDashboardMetrics(
        organizationId,
        userId,
        { startDate, endDate }
      );

      res.json({
        success: true,
        data: metrics
      });

    } catch (error) {
      console.error('Error getting dashboard metrics:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get dashboard metrics'
      });
    }
  }

  async getApprovalQueue(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const {
        priority,
        entityType,
        department,
        overdue,
        amountMin,
        amountMax,
        sortBy = 'dueDate',
        sortOrder = 'asc',
        page = 1,
        limit = 20
      } = req.query;

      const filters: any = {
        sortBy: sortBy as string,
        sortOrder: sortOrder as 'asc' | 'desc',
        limit: parseInt(limit as string),
        offset: (parseInt(page as string) - 1) * parseInt(limit as string)
      };

      if (priority) {
        filters.priority = priority as string;
      }

      if (entityType) {
        filters.entityType = entityType as string;
      }

      if (department) {
        filters.department = department as string;
      }

      if (overdue === 'true') {
        filters.overdue = true;
      }

      if (amountMin || amountMax) {
        filters.amountRange = {};
        if (amountMin) filters.amountRange.min = parseFloat(amountMin as string);
        if (amountMax) filters.amountRange.max = parseFloat(amountMax as string);
      }

      const result = await this.dashboardService.getApprovalQueue(organizationId, userId, filters);

      res.json({
        success: true,
        data: result.items,
        pagination: {
          page: parseInt(page as string),
          limit: parseInt(limit as string),
          total: result.total,
          totalPages: Math.ceil(result.total / parseInt(limit as string))
        }
      });

    } catch (error) {
      console.error('Error getting approval queue:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get approval queue'
      });
    }
  }

  async getBulkActionSummary(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { instanceIds } = req.body;

      if (!instanceIds || !Array.isArray(instanceIds) || instanceIds.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Instance IDs array is required'
        });
        return;
      }

      const summary = await this.dashboardService.getBulkActionSummary(
        organizationId,
        userId,
        instanceIds
      );

      res.json({
        success: true,
        data: summary
      });

    } catch (error) {
      console.error('Error getting bulk action summary:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get bulk action summary'
      });
    }
  }

  async getApprovalHistory(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const {
        startDate,
        endDate,
        entityType,
        action,
        page = 1,
        limit = 20
      } = req.query;

      const filters: any = {
        limit: parseInt(limit as string),
        offset: (parseInt(page as string) - 1) * parseInt(limit as string)
      };

      if (startDate && endDate) {
        filters.period = {
          startDate: new Date(startDate as string),
          endDate: new Date(endDate as string)
        };
      }

      if (entityType) {
        filters.entityType = entityType as string;
      }

      if (action) {
        filters.action = action as string;
      }

      const result = await this.dashboardService.getApprovalHistory(organizationId, userId, filters);

      res.json({
        success: true,
        data: result.entries,
        pagination: {
          page: parseInt(page as string),
          limit: parseInt(limit as string),
          total: result.total,
          totalPages: Math.ceil(result.total / parseInt(limit as string))
        }
      });

    } catch (error) {
      console.error('Error getting approval history:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get approval history'
      });
    }
  }

  async getMobileApprovalSummary(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { limit = 10 } = req.query;

      const summaries = await this.dashboardService.getMobileApprovalSummary(
        organizationId,
        userId,
        parseInt(limit as string)
      );

      res.json({
        success: true,
        data: summaries
      });

    } catch (error) {
      console.error('Error getting mobile approval summary:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get mobile approval summary'
      });
    }
  }

  async getQuickStats(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;

      // Get quick stats for the last 7 days
      const endDate = new Date();
      const startDate = new Date(endDate.getTime() - 7 * 24 * 60 * 60 * 1000);

      const metrics = await this.dashboardService.getDashboardMetrics(
        organizationId,
        userId,
        { startDate, endDate }
      );

      const quickStats = {
        pendingCount: metrics.overview.myPendingApprovals,
        overdueCount: metrics.overview.overdueApprovals,
        completedThisWeek: metrics.workload.completedByMe,
        avgApprovalTime: Math.round(metrics.overview.avgApprovalTime * 10) / 10, // Round to 1 decimal
        highPriorityCount: metrics.workload.highPriorityCount,
        urgentCount: metrics.workload.urgentCount,
        alertCount: metrics.alerts.filter(a => a.actionRequired).length
      };

      res.json({
        success: true,
        data: quickStats
      });

    } catch (error) {
      console.error('Error getting quick stats:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get quick stats'
      });
    }
  }

  async getApprovalTrends(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { period = '30' } = req.query;

      const days = parseInt(period as string);
      const endDate = new Date();
      const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);

      const metrics = await this.dashboardService.getDashboardMetrics(
        organizationId,
        userId,
        { startDate, endDate }
      );

      res.json({
        success: true,
        data: {
          period: `${days} days`,
          dailyApprovals: metrics.trends.dailyApprovals,
          categoryBreakdown: metrics.trends.categoryBreakdown,
          departmentBreakdown: metrics.trends.departmentBreakdown
        }
      });

    } catch (error) {
      console.error('Error getting approval trends:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get approval trends'
      });
    }
  }

  async getAlerts(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { severity, actionRequired } = req.query;

      // Get current metrics to extract alerts
      const endDate = new Date();
      const startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);

      const metrics = await this.dashboardService.getDashboardMetrics(
        organizationId,
        userId,
        { startDate, endDate }
      );

      let alerts = metrics.alerts;

      // Apply filters
      if (severity) {
        alerts = alerts.filter(a => a.severity === severity);
      }

      if (actionRequired !== undefined) {
        alerts = alerts.filter(a => a.actionRequired === (actionRequired === 'true'));
      }

      res.json({
        success: true,
        data: alerts
      });

    } catch (error) {
      console.error('Error getting alerts:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get alerts'
      });
    }
  }

  async getWorkloadAnalysis(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { period = '30' } = req.query;

      const days = parseInt(period as string);
      const endDate = new Date();
      const startDate = new Date(endDate.getTime() - days * 24 * 60 * 60 * 1000);

      const metrics = await this.dashboardService.getDashboardMetrics(
        organizationId,
        userId,
        { startDate, endDate }
      );

      const workloadAnalysis = {
        period: `${days} days`,
        workload: metrics.workload,
        efficiency: {
          approvalRate: metrics.overview.approvalRate,
          avgApprovalTime: metrics.overview.avgApprovalTime,
          completionRate: metrics.workload.assignedToMe > 0 ? 
            (metrics.workload.completedByMe / metrics.workload.assignedToMe) * 100 : 0
        },
        distribution: {
          byPriority: {
            urgent: metrics.workload.urgentCount,
            high: metrics.workload.highPriorityCount,
            normal: metrics.workload.assignedToMe - metrics.workload.urgentCount - metrics.workload.highPriorityCount
          }
        },
        recommendations: this.generateWorkloadRecommendations(metrics)
      };

      res.json({
        success: true,
        data: workloadAnalysis
      });

    } catch (error) {
      console.error('Error getting workload analysis:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get workload analysis'
      });
    }
  }

  private generateWorkloadRecommendations(metrics: any): Array<{
    type: string;
    priority: string;
    message: string;
    action: string;
  }> {
    const recommendations = [];

    // High overdue count
    if (metrics.overview.overdueApprovals > 5) {
      recommendations.push({
        type: 'OVERDUE_MANAGEMENT',
        priority: 'HIGH',
        message: `You have ${metrics.overview.overdueApprovals} overdue approvals`,
        action: 'Consider bulk approval for low-risk items or delegate some approvals'
      });
    }

    // High workload
    if (metrics.workload.assignedToMe > 20) {
      recommendations.push({
        type: 'WORKLOAD_OPTIMIZATION',
        priority: 'MEDIUM',
        message: 'High approval workload detected',
        action: 'Use bulk actions and filters to process approvals more efficiently'
      });
    }

    // Low completion rate
    const completionRate = metrics.workload.assignedToMe > 0 ? 
      (metrics.workload.completedByMe / metrics.workload.assignedToMe) * 100 : 100;
    
    if (completionRate < 70) {
      recommendations.push({
        type: 'COMPLETION_RATE',
        priority: 'MEDIUM',
        message: `Completion rate is ${completionRate.toFixed(1)}%`,
        action: 'Focus on completing pending approvals to improve efficiency'
      });
    }

    // High urgent count
    if (metrics.workload.urgentCount > 3) {
      recommendations.push({
        type: 'URGENT_PRIORITY',
        priority: 'HIGH',
        message: `${metrics.workload.urgentCount} urgent approvals require immediate attention`,
        action: 'Prioritize urgent approvals first'
      });
    }

    return recommendations;
  }
}
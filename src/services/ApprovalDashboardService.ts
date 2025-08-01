import { EntityManager } from '@mikro-orm/core';
import { ApprovalProcessingService, ApprovalInstance } from './ApprovalProcessingService';
import { ApprovalWorkflowService } from './ApprovalWorkflowService';

export interface DashboardMetrics {
  organizationId: string;
  userId: string;
  period: {
    startDate: Date;
    endDate: Date;
  };
  overview: {
    totalPendingApprovals: number;
    myPendingApprovals: number;
    mySubmissions: number;
    overdueApprovals: number;
    avgApprovalTime: number; // in hours
    approvalRate: number; // percentage
  };
  workload: {
    assignedToMe: number;
    completedByMe: number;
    delegatedByMe: number;
    escalatedToMe: number;
    highPriorityCount: number;
    urgentCount: number;
  };
  trends: {
    dailyApprovals: Array<{
      date: string;
      approved: number;
      rejected: number;
      pending: number;
    }>;
    categoryBreakdown: Array<{
      category: string;
      count: number;
      totalAmount: number;
      avgAmount: number;
    }>;
    departmentBreakdown: Array<{
      department: string;
      count: number;
      totalAmount: number;
    }>;
  };
  alerts: Array<{
    id: string;
    type: 'OVERDUE' | 'HIGH_VALUE' | 'POLICY_VIOLATION' | 'ESCALATION' | 'BULK_PENDING';
    severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    title: string;
    message: string;
    instanceId?: string;
    actionRequired: boolean;
    createdAt: Date;
  }>;
}

export interface ApprovalQueueItem {
  instanceId: string;
  entityType: string;
  entityId: string;
  requesterName: string;
  requesterId: string;
  amount?: number;
  currency?: string;
  description: string;
  category: string;
  department?: string;
  submittedAt: Date;
  dueDate: Date;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  currentStepName: string;
  isOverdue: boolean;
  daysSinceSubmission: number;
  hoursUntilDue: number;
  attachmentCount: number;
  hasComments: boolean;
  policyViolations?: Array<{
    rule: string;
    severity: string;
    description: string;
  }>;
  businessJustification?: string;
  tags: string[];
}

export interface BulkActionSummary {
  eligibleCount: number;
  selectedCount: number;
  totalAmount: number;
  avgAmount: number;
  categories: string[];
  departments: string[];
  dateRange: {
    earliest: Date;
    latest: Date;
  };
  riskFactors: Array<{
    type: string;
    count: number;
    description: string;
  }>;
}exp
ort interface ApprovalHistoryEntry {
  instanceId: string;
  entityType: string;
  entityId: string;
  requesterName: string;
  amount?: number;
  currency?: string;
  description: string;
  submittedAt: Date;
  completedAt: Date;
  finalStatus: 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  myAction: 'APPROVED' | 'REJECTED' | 'ESCALATED' | 'DELEGATED';
  myComments?: string;
  processingTime: number; // in hours
  stepNumber: number;
  totalSteps: number;
  workflowName: string;
}

export interface MobileApprovalSummary {
  instanceId: string;
  title: string;
  subtitle: string;
  amount?: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  dueIn: string; // "2 hours", "1 day", "overdue"
  requesterAvatar?: string;
  hasAttachments: boolean;
  quickActions: Array<{
    action: 'APPROVE' | 'REJECT' | 'VIEW_DETAILS';
    label: string;
    style: 'primary' | 'secondary' | 'danger';
  }>;
}

export class ApprovalDashboardService {
  private processingService: ApprovalProcessingService;
  private workflowService: ApprovalWorkflowService;

  constructor(private em: EntityManager) {
    this.processingService = new ApprovalProcessingService(em);
    this.workflowService = new ApprovalWorkflowService(em);
  }

  async getDashboardMetrics(
    organizationId: string,
    userId: string,
    period: { startDate: Date; endDate: Date }
  ): Promise<DashboardMetrics> {
    try {
      // Get all instances for the period
      const allInstances = await this.processingService.getApprovalInstances(organizationId, {
        dueDateRange: period
      });

      // Get instances assigned to user
      const myInstances = await this.processingService.getApprovalInstances(organizationId, {
        assignedToUser: userId,
        dueDateRange: period
      });

      // Get user's submissions
      const mySubmissions = await this.processingService.getApprovalInstances(organizationId, {
        requesterId: userId,
        dueDateRange: period
      });

      // Calculate overview metrics
      const totalPendingApprovals = allInstances.filter(i => 
        i.status === 'PENDING' || i.status === 'IN_PROGRESS'
      ).length;

      const myPendingApprovals = myInstances.filter(i => 
        i.status === 'PENDING' || i.status === 'IN_PROGRESS'
      ).length;

      const now = new Date();
      const overdueApprovals = myInstances.filter(i => 
        (i.status === 'PENDING' || i.status === 'IN_PROGRESS') && i.dueDate < now
      ).length;

      // Calculate average approval time
      const completedInstances = allInstances.filter(i => i.completedAt);
      const avgApprovalTime = completedInstances.length > 0 ? 
        completedInstances.reduce((sum, i) => {
          const time = (i.completedAt!.getTime() - i.submittedAt.getTime()) / (1000 * 60 * 60);
          return sum + time;
        }, 0) / completedInstances.length : 0;

      // Calculate approval rate
      const approvedInstances = allInstances.filter(i => i.status === 'APPROVED').length;
      const approvalRate = allInstances.length > 0 ? 
        (approvedInstances / allInstances.length) * 100 : 0;

      // Calculate workload metrics
      const assignedToMe = myInstances.length;
      const completedByMe = myInstances.filter(i => 
        i.stepHistory.some(h => h.completedBy === userId)
      ).length;

      const delegatedByMe = myInstances.filter(i => 
        i.stepHistory.some(h => h.action === 'DELEGATE' && h.completedBy === userId)
      ).length;

      const escalatedToMe = myInstances.filter(i => i.status === 'ESCALATED').length;
      const highPriorityCount = myInstances.filter(i => i.priority === 'HIGH').length;
      const urgentCount = myInstances.filter(i => i.priority === 'URGENT').length;

      // Generate trends
      const trends = await this.generateTrends(allInstances, period);

      // Generate alerts
      const alerts = await this.generateAlerts(organizationId, userId, myInstances);

      return {
        organizationId,
        userId,
        period,
        overview: {
          totalPendingApprovals,
          myPendingApprovals,
          mySubmissions: mySubmissions.length,
          overdueApprovals,
          avgApprovalTime,
          approvalRate
        },
        workload: {
          assignedToMe,
          completedByMe,
          delegatedByMe,
          escalatedToMe,
          highPriorityCount,
          urgentCount
        },
        trends,
        alerts
      };

    } catch (error) {
      throw error;
    }
  }

  async getApprovalQueue(
    organizationId: string,
    userId: string,
    filters: {
      priority?: string;
      entityType?: string;
      department?: string;
      overdue?: boolean;
      amountRange?: { min?: number; max?: number };
      sortBy?: 'dueDate' | 'amount' | 'submittedAt' | 'priority';
      sortOrder?: 'asc' | 'desc';
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ items: ApprovalQueueItem[]; total: number }> {
    try {
      // Get instances assigned to user
      const baseFilters: any = {
        assignedToUser: userId,
        status: 'PENDING'
      };

      if (filters.priority) {
        baseFilters.priority = filters.priority;
      }

      if (filters.entityType) {
        baseFilters.entityType = filters.entityType;
      }

      if (filters.amountRange) {
        baseFilters.amountRange = filters.amountRange;
      }

      let instances = await this.processingService.getApprovalInstances(organizationId, baseFilters);

      // Apply additional filters
      if (filters.department) {
        instances = instances.filter(i => 
          i.metadata.customFields?.department === filters.department
        );
      }

      if (filters.overdue) {
        const now = new Date();
        instances = instances.filter(i => i.dueDate < now);
      }

      // Sort instances
      if (filters.sortBy) {
        instances.sort((a, b) => {
          let aValue: any, bValue: any;
          
          switch (filters.sortBy) {
            case 'dueDate':
              aValue = a.dueDate.getTime();
              bValue = b.dueDate.getTime();
              break;
            case 'amount':
              aValue = a.totalAmount || 0;
              bValue = b.totalAmount || 0;
              break;
            case 'submittedAt':
              aValue = a.submittedAt.getTime();
              bValue = b.submittedAt.getTime();
              break;
            case 'priority':
              const priorityOrder = { 'URGENT': 4, 'HIGH': 3, 'NORMAL': 2, 'LOW': 1 };
              aValue = priorityOrder[a.priority];
              bValue = priorityOrder[b.priority];
              break;
            default:
              aValue = a.submittedAt.getTime();
              bValue = b.submittedAt.getTime();
          }

          return filters.sortOrder === 'desc' ? bValue - aValue : aValue - bValue;
        });
      }

      const total = instances.length;

      // Apply pagination
      if (filters.limit) {
        const offset = filters.offset || 0;
        instances = instances.slice(offset, offset + filters.limit);
      }

      // Transform to queue items
      const items = await Promise.all(instances.map(instance => 
        this.transformToQueueItem(instance, organizationId)
      ));

      return { items, total };

    } catch (error) {
      throw error;
    }
  }

  async getBulkActionSummary(
    organizationId: string,
    userId: string,
    instanceIds: string[]
  ): Promise<BulkActionSummary> {
    try {
      const instances = await Promise.all(
        instanceIds.map(id => this.processingService.getApprovalInstance(organizationId, id))
      );

      const validInstances = instances.filter(i => i !== null) as ApprovalInstance[];
      
      const eligibleCount = validInstances.filter(i => 
        i.status === 'PENDING' || i.status === 'IN_PROGRESS'
      ).length;

      const totalAmount = validInstances.reduce((sum, i) => sum + (i.totalAmount || 0), 0);
      const avgAmount = validInstances.length > 0 ? totalAmount / validInstances.length : 0;

      const categories = [...new Set(validInstances.map(i => 
        i.metadata.customFields?.category || 'Unknown'
      ))];

      const departments = [...new Set(validInstances.map(i => 
        i.metadata.customFields?.department || 'Unknown'
      ))];

      const dates = validInstances.map(i => i.submittedAt).sort((a, b) => a.getTime() - b.getTime());
      const dateRange = {
        earliest: dates[0] || new Date(),
        latest: dates[dates.length - 1] || new Date()
      };

      // Identify risk factors
      const riskFactors = [];
      
      const highValueCount = validInstances.filter(i => (i.totalAmount || 0) > 5000).length;
      if (highValueCount > 0) {
        riskFactors.push({
          type: 'HIGH_VALUE',
          count: highValueCount,
          description: `${highValueCount} high-value items (>$5,000)`
        });
      }

      const overdueCount = validInstances.filter(i => i.dueDate < new Date()).length;
      if (overdueCount > 0) {
        riskFactors.push({
          type: 'OVERDUE',
          count: overdueCount,
          description: `${overdueCount} overdue approvals`
        });
      }

      const urgentCount = validInstances.filter(i => i.priority === 'URGENT').length;
      if (urgentCount > 0) {
        riskFactors.push({
          type: 'URGENT_PRIORITY',
          count: urgentCount,
          description: `${urgentCount} urgent priority items`
        });
      }

      return {
        eligibleCount,
        selectedCount: instanceIds.length,
        totalAmount,
        avgAmount,
        categories,
        departments,
        dateRange,
        riskFactors
      };

    } catch (error) {
      throw error;
    }
  }

  async getApprovalHistory(
    organizationId: string,
    userId: string,
    filters: {
      period?: { startDate: Date; endDate: Date };
      entityType?: string;
      action?: string;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ entries: ApprovalHistoryEntry[]; total: number }> {
    try {
      // Get completed instances where user was involved
      const baseFilters: any = {};
      
      if (filters.period) {
        baseFilters.dueDateRange = filters.period;
      }

      if (filters.entityType) {
        baseFilters.entityType = filters.entityType;
      }

      let instances = await this.processingService.getApprovalInstances(organizationId, baseFilters);

      // Filter to instances where user was involved
      instances = instances.filter(instance => 
        instance.stepHistory.some(step => step.completedBy === userId) &&
        (instance.status === 'APPROVED' || instance.status === 'REJECTED' || instance.status === 'WITHDRAWN')
      );

      // Filter by action if specified
      if (filters.action) {
        instances = instances.filter(instance => 
          instance.stepHistory.some(step => 
            step.completedBy === userId && step.action === filters.action
          )
        );
      }

      const total = instances.length;

      // Apply pagination
      if (filters.limit) {
        const offset = filters.offset || 0;
        instances = instances.slice(offset, offset + filters.limit);
      }

      // Transform to history entries
      const entries = await Promise.all(instances.map(instance => 
        this.transformToHistoryEntry(instance, userId, organizationId)
      ));

      return { entries, total };

    } catch (error) {
      throw error;
    }
  }

  async getMobileApprovalSummary(
    organizationId: string,
    userId: string,
    limit: number = 10
  ): Promise<MobileApprovalSummary[]> {
    try {
      const { items } = await this.getApprovalQueue(organizationId, userId, {
        sortBy: 'dueDate',
        sortOrder: 'asc',
        limit
      });

      return items.map(item => this.transformToMobileSummary(item));

    } catch (error) {
      throw error;
    }
  }

  // Private helper methods
  private async transformToQueueItem(
    instance: ApprovalInstance,
    organizationId: string
  ): Promise<ApprovalQueueItem> {
    const now = new Date();
    const daysSinceSubmission = Math.floor(
      (now.getTime() - instance.submittedAt.getTime()) / (1000 * 60 * 60 * 24)
    );
    const hoursUntilDue = Math.floor(
      (instance.dueDate.getTime() - now.getTime()) / (1000 * 60 * 60)
    );

    // Get workflow to find current step name
    const workflow = await this.workflowService.getWorkflowById(organizationId, instance.workflowId);
    const currentStep = workflow?.steps.find(s => s.id === instance.currentStepId);

    return {
      instanceId: instance.id,
      entityType: instance.entityType,
      entityId: instance.entityId,
      requesterName: instance.requesterName,
      requesterId: instance.requesterId,
      amount: instance.totalAmount,
      currency: instance.currency,
      description: instance.metadata.customFields?.description || `${instance.entityType} #${instance.entityId}`,
      category: instance.metadata.customFields?.category || 'General',
      department: instance.metadata.customFields?.department,
      submittedAt: instance.submittedAt,
      dueDate: instance.dueDate,
      priority: instance.priority,
      currentStepName: currentStep?.name || 'Unknown Step',
      isOverdue: instance.dueDate < now,
      daysSinceSubmission,
      hoursUntilDue,
      attachmentCount: instance.metadata.customFields?.attachmentCount || 0,
      hasComments: instance.stepHistory.some(h => h.comments),
      businessJustification: instance.metadata.customFields?.businessJustification,
      tags: instance.metadata.tags || []
    };
  }

  private async transformToHistoryEntry(
    instance: ApprovalInstance,
    userId: string,
    organizationId: string
  ): Promise<ApprovalHistoryEntry> {
    const userStep = instance.stepHistory.find(step => step.completedBy === userId);
    const workflow = await this.workflowService.getWorkflowById(organizationId, instance.workflowId);
    
    const processingTime = instance.completedAt ? 
      (instance.completedAt.getTime() - instance.submittedAt.getTime()) / (1000 * 60 * 60) : 0;

    return {
      instanceId: instance.id,
      entityType: instance.entityType,
      entityId: instance.entityId,
      requesterName: instance.requesterName,
      amount: instance.totalAmount,
      currency: instance.currency,
      description: instance.metadata.customFields?.description || `${instance.entityType} #${instance.entityId}`,
      submittedAt: instance.submittedAt,
      completedAt: instance.completedAt!,
      finalStatus: instance.status as 'APPROVED' | 'REJECTED' | 'WITHDRAWN',
      myAction: userStep?.action as 'APPROVED' | 'REJECTED' | 'ESCALATED' | 'DELEGATED',
      myComments: userStep?.comments,
      processingTime,
      stepNumber: userStep?.stepNumber || 0,
      totalSteps: workflow?.steps.length || 0,
      workflowName: workflow?.name || 'Unknown Workflow'
    };
  }

  private transformToMobileSummary(item: ApprovalQueueItem): MobileApprovalSummary {
    const dueIn = this.formatDueTime(item.hoursUntilDue, item.isOverdue);
    
    return {
      instanceId: item.instanceId,
      title: `${item.entityType} - ${item.requesterName}`,
      subtitle: item.description,
      amount: item.amount ? `${item.currency || '$'}${item.amount.toLocaleString()}` : undefined,
      priority: item.priority,
      dueIn,
      hasAttachments: item.attachmentCount > 0,
      quickActions: [
        {
          action: 'APPROVE',
          label: 'Approve',
          style: 'primary'
        },
        {
          action: 'REJECT',
          label: 'Reject',
          style: 'danger'
        },
        {
          action: 'VIEW_DETAILS',
          label: 'Details',
          style: 'secondary'
        }
      ]
    };
  }

  private formatDueTime(hoursUntilDue: number, isOverdue: boolean): string {
    if (isOverdue) {
      const hoursOverdue = Math.abs(hoursUntilDue);
      if (hoursOverdue < 24) {
        return `${hoursOverdue}h overdue`;
      } else {
        const daysOverdue = Math.floor(hoursOverdue / 24);
        return `${daysOverdue}d overdue`;
      }
    }

    if (hoursUntilDue < 24) {
      return `${hoursUntilDue}h`;
    } else {
      const days = Math.floor(hoursUntilDue / 24);
      return `${days}d`;
    }
  }

  private async generateTrends(
    instances: ApprovalInstance[],
    period: { startDate: Date; endDate: Date }
  ): Promise<DashboardMetrics['trends']> {
    // Generate daily approval trends
    const dailyApprovals = [];
    const days = Math.ceil((period.endDate.getTime() - period.startDate.getTime()) / (1000 * 60 * 60 * 24));
    
    for (let i = 0; i < days; i++) {
      const date = new Date(period.startDate.getTime() + i * 24 * 60 * 60 * 1000);
      const dateStr = date.toISOString().split('T')[0];
      
      const dayInstances = instances.filter(instance => {
        const instanceDate = instance.submittedAt.toISOString().split('T')[0];
        return instanceDate === dateStr;
      });

      dailyApprovals.push({
        date: dateStr,
        approved: dayInstances.filter(i => i.status === 'APPROVED').length,
        rejected: dayInstances.filter(i => i.status === 'REJECTED').length,
        pending: dayInstances.filter(i => i.status === 'PENDING' || i.status === 'IN_PROGRESS').length
      });
    }

    // Generate category breakdown
    const categoryMap = new Map<string, { count: number; totalAmount: number }>();
    instances.forEach(instance => {
      const category = instance.metadata.customFields?.category || 'Unknown';
      const existing = categoryMap.get(category) || { count: 0, totalAmount: 0 };
      existing.count++;
      existing.totalAmount += instance.totalAmount || 0;
      categoryMap.set(category, existing);
    });

    const categoryBreakdown = Array.from(categoryMap.entries()).map(([category, data]) => ({
      category,
      count: data.count,
      totalAmount: data.totalAmount,
      avgAmount: data.count > 0 ? data.totalAmount / data.count : 0
    }));

    // Generate department breakdown
    const departmentMap = new Map<string, { count: number; totalAmount: number }>();
    instances.forEach(instance => {
      const department = instance.metadata.customFields?.department || 'Unknown';
      const existing = departmentMap.get(department) || { count: 0, totalAmount: 0 };
      existing.count++;
      existing.totalAmount += instance.totalAmount || 0;
      departmentMap.set(department, existing);
    });

    const departmentBreakdown = Array.from(departmentMap.entries()).map(([department, data]) => ({
      department,
      count: data.count,
      totalAmount: data.totalAmount
    }));

    return {
      dailyApprovals,
      categoryBreakdown,
      departmentBreakdown
    };
  }

  private async generateAlerts(
    organizationId: string,
    userId: string,
    instances: ApprovalInstance[]
  ): Promise<DashboardMetrics['alerts']> {
    const alerts = [];
    const now = new Date();

    // Overdue approvals alert
    const overdueInstances = instances.filter(i => 
      (i.status === 'PENDING' || i.status === 'IN_PROGRESS') && i.dueDate < now
    );

    if (overdueInstances.length > 0) {
      alerts.push({
        id: 'overdue-approvals',
        type: 'OVERDUE' as const,
        severity: overdueInstances.length > 5 ? 'HIGH' as const : 'MEDIUM' as const,
        title: 'Overdue Approvals',
        message: `You have ${overdueInstances.length} overdue approval${overdueInstances.length > 1 ? 's' : ''}`,
        actionRequired: true,
        createdAt: new Date()
      });
    }

    // High value approvals alert
    const highValueInstances = instances.filter(i => 
      (i.totalAmount || 0) > 10000 && (i.status === 'PENDING' || i.status === 'IN_PROGRESS')
    );

    if (highValueInstances.length > 0) {
      alerts.push({
        id: 'high-value-approvals',
        type: 'HIGH_VALUE' as const,
        severity: 'HIGH' as const,
        title: 'High Value Approvals',
        message: `${highValueInstances.length} approval${highValueInstances.length > 1 ? 's' : ''} over $10,000 pending`,
        actionRequired: true,
        createdAt: new Date()
      });
    }

    // Bulk pending alert
    const pendingCount = instances.filter(i => i.status === 'PENDING' || i.status === 'IN_PROGRESS').length;
    if (pendingCount > 10) {
      alerts.push({
        id: 'bulk-pending',
        type: 'BULK_PENDING' as const,
        severity: 'MEDIUM' as const,
        title: 'Many Pending Approvals',
        message: `You have ${pendingCount} pending approvals - consider bulk actions`,
        actionRequired: false,
        createdAt: new Date()
      });
    }

    return alerts;
  }
}
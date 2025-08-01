import { EntityManager } from '@mikro-orm/core';
import { AuditLogService } from './AuditLogService';

export interface ApprovalStep {
  id: string;
  stepNumber: number;
  name: string;
  description?: string;
  stepType: 'INDIVIDUAL' | 'GROUP' | 'ROLE_BASED' | 'CONDITIONAL' | 'PARALLEL' | 'SEQUENTIAL';
  approvers: Array<{
    type: 'USER' | 'ROLE' | 'DEPARTMENT' | 'MANAGER' | 'CUSTOM';
    identifier: string; // userId, roleId, departmentId, or custom logic identifier
    name: string;
    required: boolean;
    order?: number; // For sequential approvals
  }>;
  conditions: {
    amountRange?: { min?: number; max?: number };
    expenseTypes?: string[];
    categories?: string[];
    departments?: string[];
    locations?: string[];
    vendors?: string[];
    customRules?: Array<{
      field: string;
      operator: 'EQUALS' | 'NOT_EQUALS' | 'GREATER_THAN' | 'LESS_THAN' | 'CONTAINS' | 'IN' | 'NOT_IN';
      value: any;
      description: string;
    }>;
  };
  escalation: {
    enabled: boolean;
    timeoutHours: number;
    escalateTo: Array<{
      type: 'USER' | 'ROLE' | 'MANAGER';
      identifier: string;
      name: string;
    }>;
    escalationMessage?: string;
  };
  notifications: {
    onAssignment: boolean;
    onReminder: boolean;
    onEscalation: boolean;
    reminderIntervalHours: number;
    customMessage?: string;
  };
  autoApproval: {
    enabled: boolean;
    conditions?: {
      trustedVendors?: string[];
      recurringExpenses?: boolean;
      belowAmount?: number;
      specificCategories?: string[];
    };
  };
  metadata: {
    createdBy: string;
    createdAt: Date;
    lastModified: Date;
    version: number;
    tags?: string[];
  };
}

export interface ApprovalWorkflow {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  version: number;
  isActive: boolean;
  isDefault: boolean;
  workflowType: 'EXPENSE' | 'INVOICE' | 'PURCHASE_ORDER' | 'TRAVEL' | 'MILEAGE' | 'CUSTOM';
  priority: number; // Higher priority workflows are evaluated first
  applicabilityRules: {
    amountRange?: { min?: number; max?: number };
    expenseTypes?: string[];
    categories?: string[];
    departments?: string[];
    employeeRoles?: string[];
    locations?: string[];
    vendors?: string[];
    projects?: string[];
    customCriteria?: Record<string, any>;
  };
  steps: ApprovalStep[];
  settings: {
    allowParallelApprovals: boolean;
    requireAllApprovers: boolean;
    allowDelegation: boolean;
    allowWithdrawal: boolean;
    autoAdvanceOnApproval: boolean;
    skipWeekends: boolean;
    businessHoursOnly: boolean;
    timeZone: string;
  };
  sla: {
    totalTimeoutHours: number;
    stepTimeoutHours: number;
    escalationEnabled: boolean;
    finalEscalationTo?: {
      type: 'USER' | 'ROLE';
      identifier: string;
      name: string;
    };
  };
  analytics: {
    averageApprovalTime: number;
    approvalRate: number;
    escalationRate: number;
    bottleneckSteps: string[];
    lastAnalyzed: Date;
  };
  effectiveDate: Date;
  expiryDate?: Date;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: 'BASIC' | 'ADVANCED' | 'ENTERPRISE' | 'CUSTOM';
  industryType?: string;
  companySize?: 'SMALL' | 'MEDIUM' | 'LARGE' | 'ENTERPRISE';
  workflow: Omit<ApprovalWorkflow, 'id' | 'organizationId' | 'createdBy' | 'createdAt' | 'updatedAt'>;
  usageCount: number;
  rating: number;
  tags: string[];
  createdAt: Date;
}

export interface ApprovalInstance {
  id: string;
  organizationId: string;
  workflowId: string;
  workflowVersion: number;
  entityType: 'EXPENSE' | 'INVOICE' | 'PURCHASE_ORDER' | 'TRAVEL' | 'MILEAGE';
  entityId: string;
  requesterId: string;
  requesterName: string;
  currentStepId: string;
  currentStepNumber: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'APPROVED' | 'REJECTED' | 'ESCALATED' | 'WITHDRAWN' | 'EXPIRED';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  submittedAt: Date;
  dueDate: Date;
  completedAt?: Date;
  totalAmount?: number;
  currency?: string;
  stepHistory: Array<{
    stepId: string;
    stepName: string;
    stepNumber: number;
    assignedTo: Array<{
      type: 'USER' | 'ROLE';
      identifier: string;
      name: string;
    }>;
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ESCALATED' | 'SKIPPED' | 'DELEGATED';
    assignedAt: Date;
    completedAt?: Date;
    completedBy?: string;
    completedByName?: string;
    action: 'APPROVE' | 'REJECT' | 'ESCALATE' | 'DELEGATE' | 'REQUEST_INFO';
    comments?: string;
    attachments?: string[];
    timeSpent?: number; // in minutes
    escalationLevel?: number;
  }>;
  notifications: Array<{
    id: string;
    type: 'ASSIGNMENT' | 'REMINDER' | 'ESCALATION' | 'COMPLETION' | 'REJECTION';
    recipientId: string;
    recipientName: string;
    sentAt: Date;
    readAt?: Date;
    method: 'EMAIL' | 'IN_APP' | 'SMS' | 'PUSH';
    status: 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  }>;
  metadata: {
    source: 'WEB' | 'MOBILE' | 'API' | 'BULK_IMPORT';
    ipAddress?: string;
    userAgent?: string;
    tags?: string[];
    customFields?: Record<string, any>;
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkflowAnalytics {
  organizationId: string;
  workflowId: string;
  period: {
    startDate: Date;
    endDate: Date;
  };
  metrics: {
    totalInstances: number;
    completedInstances: number;
    pendingInstances: number;
    rejectedInstances: number;
    escalatedInstances: number;
    averageApprovalTime: number; // in hours
    medianApprovalTime: number;
    approvalRate: number; // percentage
    escalationRate: number;
    slaComplianceRate: number;
  };
  stepAnalytics: Array<{
    stepId: string;
    stepName: string;
    averageTime: number;
    approvalRate: number;
    escalationRate: number;
    bottleneckScore: number; // 0-100, higher means more bottleneck
  }>;
  approverAnalytics: Array<{
    approverId: string;
    approverName: string;
    assignedCount: number;
    completedCount: number;
    averageResponseTime: number;
    approvalRate: number;
    workloadScore: number;
  }>;
  trends: {
    volumeTrend: Array<{
      date: string;
      count: number;
    }>;
    approvalTimeTrend: Array<{
      date: string;
      averageTime: number;
    }>;
    escalationTrend: Array<{
      date: string;
      escalationRate: number;
    }>;
  };
  recommendations: Array<{
    type: 'BOTTLENECK_RESOLUTION' | 'SLA_ADJUSTMENT' | 'APPROVER_REBALANCING' | 'WORKFLOW_OPTIMIZATION';
    priority: 'LOW' | 'MEDIUM' | 'HIGH';
    description: string;
    estimatedImpact: string;
    actionItems: string[];
  }>;
}

export class ApprovalWorkflowService {
  private auditLogService: AuditLogService;
  private workflows: Map<string, ApprovalWorkflow[]> = new Map();
  private workflowTemplates: Map<string, WorkflowTemplate> = new Map();
  private approvalInstances: Map<string, ApprovalInstance[]> = new Map();

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.initializeDefaultTemplates();
  }

  async createWorkflow(
    workflowData: Omit<ApprovalWorkflow, 'id' | 'createdAt' | 'updatedAt' | 'analytics'>,
    createdBy: string
  ): Promise<ApprovalWorkflow> {
    try {
      // Validate workflow data
      await this.validateWorkflowData(workflowData);

      // Check for conflicts with existing workflows
      await this.checkWorkflowConflicts(workflowData);

      // Create workflow with analytics initialization
      const workflow: ApprovalWorkflow = {
        ...workflowData,
        id: this.generateId(),
        analytics: {
          averageApprovalTime: 0,
          approvalRate: 0,
          escalationRate: 0,
          bottleneckSteps: [],
          lastAnalyzed: new Date()
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Store workflow
      const orgWorkflows = this.workflows.get(workflow.organizationId) || [];
      orgWorkflows.push(workflow);
      this.workflows.set(workflow.organizationId, orgWorkflows);

      // Log workflow creation
      await this.auditLogService.logAction({
        organizationId: workflow.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'WORKFLOW_CREATED',
        resource: 'APPROVAL_WORKFLOW',
        resourceId: workflow.id,
        details: {
          workflowName: workflow.name,
          workflowType: workflow.workflowType,
          stepsCount: workflow.steps.length,
          isDefault: workflow.isDefault,
          applicabilityRules: workflow.applicabilityRules
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'SYSTEM',
        success: true
      });

      return workflow;

    } catch (error) {
      // Log workflow creation failure
      await this.auditLogService.logAction({
        organizationId: workflowData.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'WORKFLOW_CREATE_FAILED',
        resource: 'APPROVAL_WORKFLOW',
        resourceId: 'unknown',
        details: {
          error: (error as Error).message,
          workflowName: workflowData.name,
          workflowType: workflowData.workflowType
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'SYSTEM',
        success: false
      });

      throw error;
    }
  }

  async updateWorkflow(
    workflowId: string,
    updates: Partial<Omit<ApprovalWorkflow, 'id' | 'organizationId' | 'createdBy' | 'createdAt'>>,
    updatedBy: string,
    organizationId: string
  ): Promise<ApprovalWorkflow> {
    try {
      // Find existing workflow
      const orgWorkflows = this.workflows.get(organizationId) || [];
      const workflowIndex = orgWorkflows.findIndex(w => w.id === workflowId);
      
      if (workflowIndex === -1) {
        throw new Error('Workflow not found');
      }

      const existingWorkflow = orgWorkflows[workflowIndex];
      
      // Create updated workflow with version increment
      const updatedWorkflow: ApprovalWorkflow = {
        ...existingWorkflow,
        ...updates,
        version: existingWorkflow.version + 1,
        updatedAt: new Date()
      };

      // Validate updated workflow
      if (updates.steps || updates.applicabilityRules) {
        await this.validateWorkflowData(updatedWorkflow);
      }

      // Store updated workflow
      orgWorkflows[workflowIndex] = updatedWorkflow;
      this.workflows.set(organizationId, orgWorkflows);

      // Log workflow update
      await this.auditLogService.logAction({
        organizationId,
        userId: updatedBy,
        userEmail: '',
        action: 'WORKFLOW_UPDATED',
        resource: 'APPROVAL_WORKFLOW',
        resourceId: updatedWorkflow.id,
        details: {
          workflowName: updatedWorkflow.name,
          oldVersion: existingWorkflow.version,
          newVersion: updatedWorkflow.version,
          updatedFields: Object.keys(updates),
          isActive: updatedWorkflow.isActive
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'SYSTEM',
        success: true
      });

      return updatedWorkflow;

    } catch (error) {
      // Log workflow update failure
      await this.auditLogService.logAction({
        organizationId,
        userId: updatedBy,
        userEmail: '',
        action: 'WORKFLOW_UPDATE_FAILED',
        resource: 'APPROVAL_WORKFLOW',
        resourceId: workflowId,
        details: {
          error: (error as Error).message,
          updatedFields: Object.keys(updates)
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'SYSTEM',
        success: false
      });

      throw error;
    }
  }

  async findApplicableWorkflow(
    organizationId: string,
    entityData: {
      entityType: ApprovalInstance['entityType'];
      amount?: number;
      currency?: string;
      expenseType?: string;
      category?: string;
      department?: string;
      employeeRole?: string;
      location?: string;
      vendor?: string;
      project?: string;
      customCriteria?: Record<string, any>;
    }
  ): Promise<ApprovalWorkflow | null> {
    try {
      const orgWorkflows = this.workflows.get(organizationId) || [];
      const activeWorkflows = orgWorkflows
        .filter(w => w.isActive && w.workflowType === entityData.entityType)
        .sort((a, b) => b.priority - a.priority); // Higher priority first

      for (const workflow of activeWorkflows) {
        if (await this.isWorkflowApplicable(workflow, entityData)) {
          return workflow;
        }
      }

      // Return default workflow if no specific workflow matches
      const defaultWorkflow = activeWorkflows.find(w => w.isDefault);
      return defaultWorkflow || null;

    } catch (error) {
      console.error('Error finding applicable workflow:', error);
      return null;
    }
  }

  async createWorkflowFromTemplate(
    organizationId: string,
    templateId: string,
    customizations: {
      name: string;
      description?: string;
      applicabilityRules?: Partial<ApprovalWorkflow['applicabilityRules']>;
      stepCustomizations?: Array<{
        stepId: string;
        approvers?: ApprovalStep['approvers'];
        conditions?: Partial<ApprovalStep['conditions']>;
        escalation?: Partial<ApprovalStep['escalation']>;
      }>;
    },
    createdBy: string
  ): Promise<ApprovalWorkflow> {
    try {
      const template = this.workflowTemplates.get(templateId);
      if (!template) {
        throw new Error('Workflow template not found');
      }

      // Create workflow from template
      const workflowData: Omit<ApprovalWorkflow, 'id' | 'createdAt' | 'updatedAt' | 'analytics'> = {
        ...template.workflow,
        organizationId,
        name: customizations.name,
        description: customizations.description || template.workflow.description,
        applicabilityRules: {
          ...template.workflow.applicabilityRules,
          ...customizations.applicabilityRules
        },
        createdBy
      };

      // Apply step customizations
      if (customizations.stepCustomizations) {
        workflowData.steps = workflowData.steps.map(step => {
          const customization = customizations.stepCustomizations!.find(c => c.stepId === step.id);
          if (customization) {
            return {
              ...step,
              approvers: customization.approvers || step.approvers,
              conditions: { ...step.conditions, ...customization.conditions },
              escalation: { ...step.escalation, ...customization.escalation }
            };
          }
          return step;
        });
      }

      const workflow = await this.createWorkflow(workflowData, createdBy);

      // Update template usage count
      template.usageCount++;

      return workflow;

    } catch (error) {
      throw error;
    }
  }

  async getWorkflowTemplates(
    filters: {
      category?: WorkflowTemplate['category'];
      industryType?: string;
      companySize?: WorkflowTemplate['companySize'];
      workflowType?: ApprovalWorkflow['workflowType'];
      tags?: string[];
    } = {}
  ): Promise<WorkflowTemplate[]> {
    let templates = Array.from(this.workflowTemplates.values());

    // Apply filters
    if (filters.category) {
      templates = templates.filter(t => t.category === filters.category);
    }

    if (filters.industryType) {
      templates = templates.filter(t => t.industryType === filters.industryType);
    }

    if (filters.companySize) {
      templates = templates.filter(t => t.companySize === filters.companySize);
    }

    if (filters.workflowType) {
      templates = templates.filter(t => t.workflow.workflowType === filters.workflowType);
    }

    if (filters.tags && filters.tags.length > 0) {
      templates = templates.filter(t => 
        filters.tags!.some(tag => t.tags.includes(tag))
      );
    }

    return templates.sort((a, b) => b.rating - a.rating);
  }

  async getWorkflows(
    organizationId: string,
    filters: {
      workflowType?: ApprovalWorkflow['workflowType'];
      isActive?: boolean;
      isDefault?: boolean;
    } = {}
  ): Promise<ApprovalWorkflow[]> {
    let workflows = this.workflows.get(organizationId) || [];

    // Apply filters
    if (filters.workflowType) {
      workflows = workflows.filter(w => w.workflowType === filters.workflowType);
    }

    if (filters.isActive !== undefined) {
      workflows = workflows.filter(w => w.isActive === filters.isActive);
    }

    if (filters.isDefault !== undefined) {
      workflows = workflows.filter(w => w.isDefault === filters.isDefault);
    }

    return workflows.sort((a, b) => b.priority - a.priority);
  }

  async analyzeWorkflowPerformance(
    organizationId: string,
    workflowId: string,
    startDate: Date,
    endDate: Date
  ): Promise<WorkflowAnalytics> {
    try {
      const workflow = await this.getWorkflowById(organizationId, workflowId);
      if (!workflow) {
        throw new Error('Workflow not found');
      }

      const instances = this.approvalInstances.get(organizationId) || [];
      const workflowInstances = instances.filter(i => 
        i.workflowId === workflowId &&
        i.submittedAt >= startDate &&
        i.submittedAt <= endDate
      );

      // Calculate basic metrics
      const totalInstances = workflowInstances.length;
      const completedInstances = workflowInstances.filter(i => i.status === 'APPROVED').length;
      const pendingInstances = workflowInstances.filter(i => i.status === 'PENDING' || i.status === 'IN_PROGRESS').length;
      const rejectedInstances = workflowInstances.filter(i => i.status === 'REJECTED').length;
      const escalatedInstances = workflowInstances.filter(i => i.status === 'ESCALATED').length;

      // Calculate approval times
      const completedWithTimes = workflowInstances.filter(i => i.completedAt);
      const approvalTimes = completedWithTimes.map(i => 
        (i.completedAt!.getTime() - i.submittedAt.getTime()) / (1000 * 60 * 60) // hours
      );
      
      const averageApprovalTime = approvalTimes.length > 0 ? 
        approvalTimes.reduce((sum, time) => sum + time, 0) / approvalTimes.length : 0;
      
      const medianApprovalTime = approvalTimes.length > 0 ? 
        this.calculateMedian(approvalTimes) : 0;

      // Calculate rates
      const approvalRate = totalInstances > 0 ? (completedInstances / totalInstances) * 100 : 0;
      const escalationRate = totalInstances > 0 ? (escalatedInstances / totalInstances) * 100 : 0;
      const slaComplianceRate = this.calculateSLACompliance(workflowInstances, workflow);

      // Analyze steps
      const stepAnalytics = this.analyzeStepPerformance(workflowInstances, workflow);

      // Analyze approvers
      const approverAnalytics = this.analyzeApproverPerformance(workflowInstances);

      // Generate trends
      const trends = this.generateTrends(workflowInstances, startDate, endDate);

      // Generate recommendations
      const recommendations = this.generateRecommendations(
        { averageApprovalTime, approvalRate, escalationRate, slaComplianceRate },
        stepAnalytics,
        approverAnalytics
      );

      return {
        organizationId,
        workflowId,
        period: { startDate, endDate },
        metrics: {
          totalInstances,
          completedInstances,
          pendingInstances,
          rejectedInstances,
          escalatedInstances,
          averageApprovalTime,
          medianApprovalTime,
          approvalRate,
          escalationRate,
          slaComplianceRate
        },
        stepAnalytics,
        approverAnalytics,
        trends,
        recommendations
      };

    } catch (error) {
      throw error;
    }
  }

  async getWorkflowById(organizationId: string, workflowId: string): Promise<ApprovalWorkflow | null> {
    const workflows = this.workflows.get(organizationId) || [];
    return workflows.find(w => w.id === workflowId) || null;
  }

  // Private helper methods
  private async validateWorkflowData(workflowData: Partial<ApprovalWorkflow>): Promise<void> {
    if (!workflowData.name || workflowData.name.trim().length === 0) {
      throw new Error('Workflow name is required');
    }

    if (!workflowData.workflowType) {
      throw new Error('Workflow type is required');
    }

    if (!workflowData.steps || workflowData.steps.length === 0) {
      throw new Error('At least one approval step is required');
    }

    // Validate steps
    for (const step of workflowData.steps) {
      if (!step.name || step.name.trim().length === 0) {
        throw new Error(`Step ${step.stepNumber} name is required`);
      }

      if (!step.approvers || step.approvers.length === 0) {
        throw new Error(`Step ${step.stepNumber} must have at least one approver`);
      }

      if (step.escalation.enabled && step.escalation.timeoutHours <= 0) {
        throw new Error(`Step ${step.stepNumber} escalation timeout must be positive`);
      }
    }

    // Validate step numbers are sequential
    const stepNumbers = workflowData.steps.map(s => s.stepNumber).sort((a, b) => a - b);
    for (let i = 0; i < stepNumbers.length; i++) {
      if (stepNumbers[i] !== i + 1) {
        throw new Error('Step numbers must be sequential starting from 1');
      }
    }
  }

  private async checkWorkflowConflicts(workflowData: Partial<ApprovalWorkflow>): Promise<void> {
    const existingWorkflows = this.workflows.get(workflowData.organizationId!) || [];
    
    // Check for default workflow conflicts
    if (workflowData.isDefault) {
      const existingDefault = existingWorkflows.find(w => 
        w.isDefault && 
        w.workflowType === workflowData.workflowType &&
        w.isActive
      );
      
      if (existingDefault) {
        throw new Error(`A default workflow already exists for ${workflowData.workflowType}`);
      }
    }

    // Check for name conflicts
    const nameConflict = existingWorkflows.find(w => 
      w.name === workflowData.name && w.isActive
    );
    
    if (nameConflict) {
      throw new Error(`A workflow with name "${workflowData.name}" already exists`);
    }
  }

  private async isWorkflowApplicable(
    workflow: ApprovalWorkflow,
    entityData: any
  ): Promise<boolean> {
    const rules = workflow.applicabilityRules;

    // Check amount range
    if (rules.amountRange && entityData.amount !== undefined) {
      if (rules.amountRange.min !== undefined && entityData.amount < rules.amountRange.min) {
        return false;
      }
      if (rules.amountRange.max !== undefined && entityData.amount > rules.amountRange.max) {
        return false;
      }
    }

    // Check expense types
    if (rules.expenseTypes && entityData.expenseType) {
      if (!rules.expenseTypes.includes(entityData.expenseType)) {
        return false;
      }
    }

    // Check categories
    if (rules.categories && entityData.category) {
      if (!rules.categories.includes(entityData.category)) {
        return false;
      }
    }

    // Check departments
    if (rules.departments && entityData.department) {
      if (!rules.departments.includes(entityData.department)) {
        return false;
      }
    }

    // Check employee roles
    if (rules.employeeRoles && entityData.employeeRole) {
      if (!rules.employeeRoles.includes(entityData.employeeRole)) {
        return false;
      }
    }

    // Check locations
    if (rules.locations && entityData.location) {
      if (!rules.locations.includes(entityData.location)) {
        return false;
      }
    }

    // Check vendors
    if (rules.vendors && entityData.vendor) {
      if (!rules.vendors.includes(entityData.vendor)) {
        return false;
      }
    }

    // Check projects
    if (rules.projects && entityData.project) {
      if (!rules.projects.includes(entityData.project)) {
        return false;
      }
    }

    // Check custom criteria
    if (rules.customCriteria && entityData.customCriteria) {
      for (const [key, value] of Object.entries(rules.customCriteria)) {
        if (entityData.customCriteria[key] !== value) {
          return false;
        }
      }
    }

    return true;
  }

  private calculateMedian(numbers: number[]): number {
    const sorted = [...numbers].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 0 ? 
      (sorted[mid - 1] + sorted[mid]) / 2 : 
      sorted[mid];
  }

  private calculateSLACompliance(instances: ApprovalInstance[], workflow: ApprovalWorkflow): number {
    const completedInstances = instances.filter(i => i.completedAt);
    if (completedInstances.length === 0) return 100;

    const compliantInstances = completedInstances.filter(i => {
      const totalTime = (i.completedAt!.getTime() - i.submittedAt.getTime()) / (1000 * 60 * 60);
      return totalTime <= workflow.sla.totalTimeoutHours;
    });

    return (compliantInstances.length / completedInstances.length) * 100;
  }

  private analyzeStepPerformance(instances: ApprovalInstance[], workflow: ApprovalWorkflow): WorkflowAnalytics['stepAnalytics'] {
    return workflow.steps.map(step => {
      const stepHistory = instances.flatMap(i => 
        i.stepHistory.filter(h => h.stepId === step.id)
      );

      const completedSteps = stepHistory.filter(h => h.completedAt);
      const approvedSteps = stepHistory.filter(h => h.action === 'APPROVE');
      const escalatedSteps = stepHistory.filter(h => h.action === 'ESCALATE');

      const averageTime = completedSteps.length > 0 ? 
        completedSteps.reduce((sum, h) => {
          const time = (h.completedAt!.getTime() - h.assignedAt.getTime()) / (1000 * 60 * 60);
          return sum + time;
        }, 0) / completedSteps.length : 0;

      const approvalRate = stepHistory.length > 0 ? 
        (approvedSteps.length / stepHistory.length) * 100 : 0;

      const escalationRate = stepHistory.length > 0 ? 
        (escalatedSteps.length / stepHistory.length) * 100 : 0;

      // Simple bottleneck score based on average time and escalation rate
      const bottleneckScore = Math.min(100, (averageTime * 2) + escalationRate);

      return {
        stepId: step.id,
        stepName: step.name,
        averageTime,
        approvalRate,
        escalationRate,
        bottleneckScore
      };
    });
  }

  private analyzeApproverPerformance(instances: ApprovalInstance[]): WorkflowAnalytics['approverAnalytics'] {
    const approverMap = new Map<string, {
      name: string;
      assigned: number;
      completed: number;
      totalResponseTime: number;
      approved: number;
    }>();

    instances.forEach(instance => {
      instance.stepHistory.forEach(step => {
        if (step.completedBy) {
          const key = step.completedBy;
          const existing = approverMap.get(key) || {
            name: step.completedByName || key,
            assigned: 0,
            completed: 0,
            totalResponseTime: 0,
            approved: 0
          };

          existing.assigned++;
          if (step.completedAt) {
            existing.completed++;
            const responseTime = (step.completedAt.getTime() - step.assignedAt.getTime()) / (1000 * 60 * 60);
            existing.totalResponseTime += responseTime;
            
            if (step.action === 'APPROVE') {
              existing.approved++;
            }
          }

          approverMap.set(key, existing);
        }
      });
    });

    return Array.from(approverMap.entries()).map(([approverId, data]) => ({
      approverId,
      approverName: data.name,
      assignedCount: data.assigned,
      completedCount: data.completed,
      averageResponseTime: data.completed > 0 ? data.totalResponseTime / data.completed : 0,
      approvalRate: data.completed > 0 ? (data.approved / data.completed) * 100 : 0,
      workloadScore: data.assigned // Simplified workload score
    }));
  }

  private generateTrends(instances: ApprovalInstance[], startDate: Date, endDate: Date): WorkflowAnalytics['trends'] {
    // Generate daily data points
    const days = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
    const volumeTrend = [];
    const approvalTimeTrend = [];
    const escalationTrend = [];

    for (let i = 0; i < days; i++) {
      const date = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000);
      const dateStr = date.toISOString().split('T')[0];
      
      const dayInstances = instances.filter(instance => {
        const instanceDate = instance.submittedAt.toISOString().split('T')[0];
        return instanceDate === dateStr;
      });

      volumeTrend.push({
        date: dateStr,
        count: dayInstances.length
      });

      const completedToday = dayInstances.filter(i => i.completedAt);
      const avgTime = completedToday.length > 0 ? 
        completedToday.reduce((sum, i) => {
          return sum + (i.completedAt!.getTime() - i.submittedAt.getTime()) / (1000 * 60 * 60);
        }, 0) / completedToday.length : 0;

      approvalTimeTrend.push({
        date: dateStr,
        averageTime: avgTime
      });

      const escalatedToday = dayInstances.filter(i => i.status === 'ESCALATED');
      const escalationRate = dayInstances.length > 0 ? 
        (escalatedToday.length / dayInstances.length) * 100 : 0;

      escalationTrend.push({
        date: dateStr,
        escalationRate
      });
    }

    return {
      volumeTrend,
      approvalTimeTrend,
      escalationTrend
    };
  }

  private generateRecommendations(
    metrics: { averageApprovalTime: number; approvalRate: number; escalationRate: number; slaComplianceRate: number },
    stepAnalytics: WorkflowAnalytics['stepAnalytics'],
    approverAnalytics: WorkflowAnalytics['approverAnalytics']
  ): WorkflowAnalytics['recommendations'] {
    const recommendations = [];

    // Check for bottlenecks
    const bottleneckSteps = stepAnalytics.filter(s => s.bottleneckScore > 70);
    if (bottleneckSteps.length > 0) {
      recommendations.push({
        type: 'BOTTLENECK_RESOLUTION' as const,
        priority: 'HIGH' as const,
        description: `${bottleneckSteps.length} step(s) identified as bottlenecks`,
        estimatedImpact: 'Could reduce approval time by 20-40%',
        actionItems: [
          'Add additional approvers to bottleneck steps',
          'Implement parallel approval for high-scoring steps',
          'Review and optimize step conditions'
        ]
      });
    }

    // Check SLA compliance
    if (metrics.slaComplianceRate < 80) {
      recommendations.push({
        type: 'SLA_ADJUSTMENT' as const,
        priority: 'MEDIUM' as const,
        description: `SLA compliance is ${metrics.slaComplianceRate.toFixed(1)}%, below recommended 80%`,
        estimatedImpact: 'Improve user satisfaction and process efficiency',
        actionItems: [
          'Extend SLA timeouts for complex approvals',
          'Implement automated reminders',
          'Add escalation paths for overdue approvals'
        ]
      });
    }

    // Check approver workload
    const overloadedApprovers = approverAnalytics.filter(a => a.workloadScore > 50);
    if (overloadedApprovers.length > 0) {
      recommendations.push({
        type: 'APPROVER_REBALANCING' as const,
        priority: 'MEDIUM' as const,
        description: `${overloadedApprovers.length} approver(s) have high workload`,
        estimatedImpact: 'Reduce approval delays and improve response times',
        actionItems: [
          'Distribute workload more evenly across approvers',
          'Add backup approvers for high-volume periods',
          'Implement delegation capabilities'
        ]
      });
    }

    // Check escalation rate
    if (metrics.escalationRate > 15) {
      recommendations.push({
        type: 'WORKFLOW_OPTIMIZATION' as const,
        priority: 'HIGH' as const,
        description: `Escalation rate is ${metrics.escalationRate.toFixed(1)}%, above recommended 15%`,
        estimatedImpact: 'Reduce management overhead and improve efficiency',
        actionItems: [
          'Review and adjust approval thresholds',
          'Improve approver training and guidelines',
          'Implement auto-approval for low-risk items'
        ]
      });
    }

    return recommendations;
  }

  private initializeDefaultTemplates(): void {
    // Basic expense approval template
    const basicExpenseTemplate: WorkflowTemplate = {
      id: 'template-basic-expense',
      name: 'Basic Expense Approval',
      description: 'Simple two-step approval process for general expenses',
      category: 'BASIC',
      companySize: 'SMALL',
      workflow: {
        name: 'Basic Expense Approval',
        description: 'Manager approval for expenses under $500, director approval for higher amounts',
        version: 1,
        isActive: true,
        isDefault: true,
        workflowType: 'EXPENSE',
        priority: 1,
        applicabilityRules: {},
        steps: [
          {
            id: 'step-manager',
            stepNumber: 1,
            name: 'Manager Approval',
            stepType: 'INDIVIDUAL',
            approvers: [
              {
                type: 'MANAGER',
                identifier: 'direct_manager',
                name: 'Direct Manager',
                required: true
              }
            ],
            conditions: {
              amountRange: { max: 500 }
            },
            escalation: {
              enabled: true,
              timeoutHours: 48,
              escalateTo: [
                {
                  type: 'ROLE',
                  identifier: 'director',
                  name: 'Department Director'
                }
              ]
            },
            notifications: {
              onAssignment: true,
              onReminder: true,
              onEscalation: true,
              reminderIntervalHours: 24
            },
            autoApproval: {
              enabled: false
            },
            metadata: {
              createdBy: 'system',
              createdAt: new Date(),
              lastModified: new Date(),
              version: 1
            }
          },
          {
            id: 'step-director',
            stepNumber: 2,
            name: 'Director Approval',
            stepType: 'INDIVIDUAL',
            approvers: [
              {
                type: 'ROLE',
                identifier: 'director',
                name: 'Department Director',
                required: true
              }
            ],
            conditions: {
              amountRange: { min: 500 }
            },
            escalation: {
              enabled: true,
              timeoutHours: 72,
              escalateTo: [
                {
                  type: 'ROLE',
                  identifier: 'vp',
                  name: 'Vice President'
                }
              ]
            },
            notifications: {
              onAssignment: true,
              onReminder: true,
              onEscalation: true,
              reminderIntervalHours: 24
            },
            autoApproval: {
              enabled: false
            },
            metadata: {
              createdBy: 'system',
              createdAt: new Date(),
              lastModified: new Date(),
              version: 1
            }
          }
        ],
        settings: {
          allowParallelApprovals: false,
          requireAllApprovers: true,
          allowDelegation: true,
          allowWithdrawal: true,
          autoAdvanceOnApproval: true,
          skipWeekends: true,
          businessHoursOnly: false,
          timeZone: 'UTC'
        },
        sla: {
          totalTimeoutHours: 120,
          stepTimeoutHours: 48,
          escalationEnabled: true
        },
        effectiveDate: new Date(),
        createdBy: 'system'
      },
      usageCount: 0,
      rating: 4.5,
      tags: ['basic', 'expense', 'two-step', 'manager', 'director'],
      createdAt: new Date()
    };

    this.workflowTemplates.set(basicExpenseTemplate.id, basicExpenseTemplate);
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
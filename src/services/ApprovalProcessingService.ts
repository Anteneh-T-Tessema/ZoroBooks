import { EntityManager } from '@mikro-orm/core';
import { AuditLogService } from './AuditLogService';
import { ApprovalWorkflowService, ApprovalInstance, ApprovalWorkflow } from './ApprovalWorkflowService';
import { EmailNotificationService } from './EmailNotificationService';

export interface ApprovalAction {
  instanceId: string;
  stepId: string;
  approverId: string;
  approverName: string;
  action: 'APPROVE' | 'REJECT' | 'ESCALATE' | 'DELEGATE' | 'REQUEST_INFO' | 'WITHDRAW';
  comments?: string;
  attachments?: string[];
  delegateTo?: {
    userId: string;
    userName: string;
    reason: string;
  };
  requestedInfo?: {
    questions: string[];
    dueDate: Date;
  };
}

export interface ApprovalProcessingResult {
  success: boolean;
  instance: ApprovalInstance;
  nextStep?: {
    stepId: string;
    stepName: string;
    assignedTo: Array<{
      type: 'USER' | 'ROLE';
      identifier: string;
      name: string;
    }>;
  };
  finalStatus?: 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  notifications: Array<{
    recipientId: string;
    type: string;
    message: string;
  }>;
  error?: string;
}

export interface EscalationRule {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  triggerConditions: {
    timeoutHours: number;
    stepTypes?: string[];
    amountThreshold?: number;
    workflowTypes?: string[];
    departments?: string[];
  };
  escalationActions: Array<{
    type: 'NOTIFY_MANAGER' | 'REASSIGN' | 'AUTO_APPROVE' | 'ESCALATE_TO_ROLE' | 'SEND_ALERT';
    target?: {
      type: 'USER' | 'ROLE' | 'MANAGER';
      identifier: string;
      name: string;
    };
    message?: string;
    priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
  }>;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ApprovalReminder {
  id: string;
  instanceId: string;
  stepId: string;
  approverId: string;
  approverName: string;
  reminderType: 'INITIAL' | 'FOLLOW_UP' | 'URGENT' | 'FINAL';
  scheduledAt: Date;
  sentAt?: Date;
  status: 'PENDING' | 'SENT' | 'FAILED' | 'CANCELLED';
  attemptCount: number;
  maxAttempts: number;
  message: string;
  channels: Array<'EMAIL' | 'IN_APP' | 'SMS' | 'PUSH'>;
}

export interface ApprovalDelegation {
  id: string;
  instanceId: string;
  stepId: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  reason: string;
  delegatedAt: Date;
  expiresAt?: Date;
  isActive: boolean;
  originalDueDate: Date;
  newDueDate: Date;
}

export interface BulkApprovalRequest {
  instanceIds: string[];
  action: 'APPROVE' | 'REJECT';
  approverId: string;
  approverName: string;
  comments?: string;
  applyToAll: boolean;
  filters?: {
    amountRange?: { min?: number; max?: number };
    expenseTypes?: string[];
    departments?: string[];
    submittedDateRange?: { start: Date; end: Date };
  };
}

export interface BulkApprovalResult {
  totalRequested: number;
  successful: Array<{
    instanceId: string;
    entityId: string;
    amount?: number;
    status: string;
  }>;
  failed: Array<{
    instanceId: string;
    entityId: string;
    error: string;
  }>;
  summary: {
    approvedCount: number;
    rejectedCount: number;
    failedCount: number;
    totalProcessed: number;
  };
}

export class ApprovalProcessingService {
  private auditLogService: AuditLogService;
  private workflowService: ApprovalWorkflowService;
  private emailService: EmailNotificationService;
  private approvalInstances: Map<string, ApprovalInstance[]> = new Map();
  private escalationRules: Map<string, EscalationRule[]> = new Map();
  private reminders: Map<string, ApprovalReminder[]> = new Map();
  private delegations: Map<string, ApprovalDelegation[]> = new Map();
  private processingQueue: ApprovalInstance[] = [];
  private isProcessing = false;

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.workflowService = new ApprovalWorkflowService(em);
    this.emailService = new EmailNotificationService(em);
    this.startProcessingQueue();
    this.startReminderProcessor();
    this.startEscalationProcessor();
  }

  async startApprovalProcess(
    organizationId: string,
    entityType: ApprovalInstance['entityType'],
    entityId: string,
    requesterId: string,
    requesterName: string,
    entityData: {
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
  ): Promise<ApprovalProcessingResult> {
    try {
      // Find applicable workflow
      const workflow = await this.workflowService.findApplicableWorkflow(organizationId, {
        entityType,
        ...entityData
      });

      if (!workflow) {
        throw new Error('No applicable approval workflow found');
      }

      // Create approval instance
      const instance: ApprovalInstance = {
        id: this.generateId(),
        organizationId,
        workflowId: workflow.id,
        workflowVersion: workflow.version,
        entityType,
        entityId,
        requesterId,
        requesterName,
        currentStepId: workflow.steps[0].id,
        currentStepNumber: 1,
        status: 'PENDING',
        priority: this.calculatePriority(entityData.amount, entityType),
        submittedAt: new Date(),
        dueDate: this.calculateDueDate(workflow.sla.totalTimeoutHours),
        totalAmount: entityData.amount,
        currency: entityData.currency,
        stepHistory: [],
        notifications: [],
        metadata: {
          source: 'WEB',
          tags: [],
          customFields: entityData.customCriteria || {}
        },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Store instance
      const orgInstances = this.approvalInstances.get(organizationId) || [];
      orgInstances.push(instance);
      this.approvalInstances.set(organizationId, orgInstances);

      // Start first step
      const result = await this.processNextStep(instance, workflow);

      // Log approval process start
      await this.auditLogService.logAction({
        organizationId,
        userId: requesterId,
        userEmail: '',
        action: 'APPROVAL_PROCESS_STARTED',
        resource: 'APPROVAL_INSTANCE',
        resourceId: instance.id,
        details: {
          workflowId: workflow.id,
          workflowName: workflow.name,
          entityType,
          entityId,
          totalAmount: entityData.amount,
          currency: entityData.currency,
          currentStep: workflow.steps[0].name,
          priority: instance.priority
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'SYSTEM',
        success: true
      });

      return result;

    } catch (error) {
      // Log approval process failure
      await this.auditLogService.logAction({
        organizationId,
        userId: requesterId,
        userEmail: '',
        action: 'APPROVAL_PROCESS_START_FAILED',
        resource: 'APPROVAL_INSTANCE',
        resourceId: 'unknown',
        details: {
          error: (error as Error).message,
          entityType,
          entityId,
          amount: entityData.amount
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

  async processApprovalAction(
    organizationId: string,
    action: ApprovalAction
  ): Promise<ApprovalProcessingResult> {
    try {
      // Find approval instance
      const instance = await this.getApprovalInstance(organizationId, action.instanceId);
      if (!instance) {
        throw new Error('Approval instance not found');
      }

      // Get workflow
      const workflow = await this.workflowService.getWorkflowById(organizationId, instance.workflowId);
      if (!workflow) {
        throw new Error('Workflow not found');
      }

      // Validate action
      await this.validateApprovalAction(instance, workflow, action);

      // Process the action
      const result = await this.executeApprovalAction(instance, workflow, action);

      // Update instance
      await this.updateApprovalInstance(organizationId, result.instance);

      // Log approval action
      await this.auditLogService.logAction({
        organizationId,
        userId: action.approverId,
        userEmail: '',
        action: `APPROVAL_${action.action}`,
        resource: 'APPROVAL_INSTANCE',
        resourceId: instance.id,
        details: {
          stepId: action.stepId,
          stepName: workflow.steps.find(s => s.id === action.stepId)?.name,
          action: action.action,
          comments: action.comments,
          entityType: instance.entityType,
          entityId: instance.entityId,
          totalAmount: instance.totalAmount,
          finalStatus: result.finalStatus
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: action.action === 'REJECT' ? 'HIGH' : 'MEDIUM',
        category: 'SYSTEM',
        success: true
      });

      return result;

    } catch (error) {
      // Log approval action failure
      await this.auditLogService.logAction({
        organizationId,
        userId: action.approverId,
        userEmail: '',
        action: 'APPROVAL_ACTION_FAILED',
        resource: 'APPROVAL_INSTANCE',
        resourceId: action.instanceId,
        details: {
          error: (error as Error).message,
          action: action.action,
          stepId: action.stepId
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

  async processBulkApproval(
    organizationId: string,
    request: BulkApprovalRequest
  ): Promise<BulkApprovalResult> {
    const result: BulkApprovalResult = {
      totalRequested: request.instanceIds.length,
      successful: [],
      failed: [],
      summary: {
        approvedCount: 0,
        rejectedCount: 0,
        failedCount: 0,
        totalProcessed: 0
      }
    };

    try {
      // Get instances to process
      let instancesToProcess = [];
      
      if (request.applyToAll && request.filters) {
        instancesToProcess = await this.getInstancesByFilters(organizationId, request.filters);
      } else {
        for (const instanceId of request.instanceIds) {
          const instance = await this.getApprovalInstance(organizationId, instanceId);
          if (instance) {
            instancesToProcess.push(instance);
          }
        }
      }

      // Process each instance
      for (const instance of instancesToProcess) {
        try {
          const action: ApprovalAction = {
            instanceId: instance.id,
            stepId: instance.currentStepId,
            approverId: request.approverId,
            approverName: request.approverName,
            action: request.action,
            comments: request.comments
          };

          const actionResult = await this.processApprovalAction(organizationId, action);

          result.successful.push({
            instanceId: instance.id,
            entityId: instance.entityId,
            amount: instance.totalAmount,
            status: actionResult.finalStatus || actionResult.instance.status
          });

          if (request.action === 'APPROVE') {
            result.summary.approvedCount++;
          } else {
            result.summary.rejectedCount++;
          }

        } catch (error) {
          result.failed.push({
            instanceId: instance.id,
            entityId: instance.entityId,
            error: (error as Error).message
          });
          result.summary.failedCount++;
        }

        result.summary.totalProcessed++;
      }

      // Log bulk approval
      await this.auditLogService.logAction({
        organizationId,
        userId: request.approverId,
        userEmail: '',
        action: 'BULK_APPROVAL_PROCESSED',
        resource: 'APPROVAL_INSTANCE',
        resourceId: 'bulk',
        details: {
          action: request.action,
          totalRequested: result.totalRequested,
          successful: result.successful.length,
          failed: result.failed.length,
          applyToAll: request.applyToAll,
          filters: request.filters
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'SYSTEM',
        success: true
      });

      return result;

    } catch (error) {
      throw error;
    }
  }

  async delegateApproval(
    organizationId: string,
    instanceId: string,
    stepId: string,
    fromUserId: string,
    fromUserName: string,
    toUserId: string,
    toUserName: string,
    reason: string,
    expiresAt?: Date
  ): Promise<ApprovalDelegation> {
    try {
      const instance = await this.getApprovalInstance(organizationId, instanceId);
      if (!instance) {
        throw new Error('Approval instance not found');
      }

      const workflow = await this.workflowService.getWorkflowById(organizationId, instance.workflowId);
      if (!workflow || !workflow.settings.allowDelegation) {
        throw new Error('Delegation not allowed for this workflow');
      }

      // Create delegation
      const delegation: ApprovalDelegation = {
        id: this.generateId(),
        instanceId,
        stepId,
        fromUserId,
        fromUserName,
        toUserId,
        toUserName,
        reason,
        delegatedAt: new Date(),
        expiresAt,
        isActive: true,
        originalDueDate: instance.dueDate,
        newDueDate: expiresAt || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days default
      };

      // Store delegation
      const orgDelegations = this.delegations.get(organizationId) || [];
      orgDelegations.push(delegation);
      this.delegations.set(organizationId, orgDelegations);

      // Update instance step history
      instance.stepHistory.push({
        stepId,
        stepName: workflow.steps.find(s => s.id === stepId)?.name || 'Unknown Step',
        stepNumber: instance.currentStepNumber,
        assignedTo: [{ type: 'USER', identifier: toUserId, name: toUserName }],
        status: 'DELEGATED',
        assignedAt: new Date(),
        action: 'DELEGATE',
        comments: reason
      });

      // Update instance
      instance.updatedAt = new Date();
      await this.updateApprovalInstance(organizationId, instance);

      // Send notification to delegate
      await this.sendNotification(organizationId, {
        instanceId,
        type: 'DELEGATION',
        recipientId: toUserId,
        recipientName: toUserName,
        message: `You have been delegated an approval task by ${fromUserName}. Reason: ${reason}`,
        method: 'EMAIL',
        priority: 'NORMAL'
      });

      // Log delegation
      await this.auditLogService.logAction({
        organizationId,
        userId: fromUserId,
        userEmail: '',
        action: 'APPROVAL_DELEGATED',
        resource: 'APPROVAL_INSTANCE',
        resourceId: instanceId,
        details: {
          stepId,
          fromUser: fromUserName,
          toUser: toUserName,
          reason,
          expiresAt
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'SYSTEM',
        success: true
      });

      return delegation;

    } catch (error) {
      throw error;
    }
  }

  async withdrawApproval(
    organizationId: string,
    instanceId: string,
    requesterId: string,
    reason: string
  ): Promise<ApprovalProcessingResult> {
    try {
      const instance = await this.getApprovalInstance(organizationId, instanceId);
      if (!instance) {
        throw new Error('Approval instance not found');
      }

      if (instance.requesterId !== requesterId) {
        throw new Error('Only the original requester can withdraw the approval');
      }

      const workflow = await this.workflowService.getWorkflowById(organizationId, instance.workflowId);
      if (!workflow || !workflow.settings.allowWithdrawal) {
        throw new Error('Withdrawal not allowed for this workflow');
      }

      if (instance.status === 'APPROVED' || instance.status === 'REJECTED') {
        throw new Error('Cannot withdraw a completed approval');
      }

      // Update instance status
      instance.status = 'WITHDRAWN';
      instance.completedAt = new Date();
      instance.updatedAt = new Date();

      // Add to step history
      instance.stepHistory.push({
        stepId: instance.currentStepId,
        stepName: 'Withdrawal',
        stepNumber: instance.currentStepNumber,
        assignedTo: [{ type: 'USER', identifier: requesterId, name: instance.requesterName }],
        status: 'SKIPPED',
        assignedAt: new Date(),
        completedAt: new Date(),
        completedBy: requesterId,
        completedByName: instance.requesterName,
        action: 'REQUEST_INFO',
        comments: reason
      });

      await this.updateApprovalInstance(organizationId, instance);

      // Cancel pending reminders
      await this.cancelReminders(instanceId);

      // Notify current approvers
      const notifications = await this.notifyWithdrawal(instance, reason);

      // Log withdrawal
      await this.auditLogService.logAction({
        organizationId,
        userId: requesterId,
        userEmail: '',
        action: 'APPROVAL_WITHDRAWN',
        resource: 'APPROVAL_INSTANCE',
        resourceId: instanceId,
        details: {
          reason,
          currentStep: instance.currentStepId,
          entityType: instance.entityType,
          entityId: instance.entityId
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'SYSTEM',
        success: true
      });

      return {
        success: true,
        instance,
        finalStatus: 'WITHDRAWN',
        notifications
      };

    } catch (error) {
      throw error;
    }
  }

  async getApprovalInstance(organizationId: string, instanceId: string): Promise<ApprovalInstance | null> {
    const instances = this.approvalInstances.get(organizationId) || [];
    return instances.find(i => i.id === instanceId) || null;
  }

  async getApprovalInstances(
    organizationId: string,
    filters: {
      status?: ApprovalInstance['status'];
      entityType?: ApprovalInstance['entityType'];
      requesterId?: string;
      currentStepId?: string;
      priority?: ApprovalInstance['priority'];
      assignedToUser?: string;
      dueDateRange?: { start: Date; end: Date };
      amountRange?: { min?: number; max?: number };
    } = {}
  ): Promise<ApprovalInstance[]> {
    let instances = this.approvalInstances.get(organizationId) || [];

    // Apply filters
    if (filters.status) {
      instances = instances.filter(i => i.status === filters.status);
    }

    if (filters.entityType) {
      instances = instances.filter(i => i.entityType === filters.entityType);
    }

    if (filters.requesterId) {
      instances = instances.filter(i => i.requesterId === filters.requesterId);
    }

    if (filters.currentStepId) {
      instances = instances.filter(i => i.currentStepId === filters.currentStepId);
    }

    if (filters.priority) {
      instances = instances.filter(i => i.priority === filters.priority);
    }

    if (filters.assignedToUser) {
      instances = instances.filter(i => 
        i.stepHistory.some(h => 
          h.assignedTo.some(a => a.identifier === filters.assignedToUser) &&
          !h.completedAt
        )
      );
    }

    if (filters.dueDateRange) {
      instances = instances.filter(i => 
        i.dueDate >= filters.dueDateRange!.start && 
        i.dueDate <= filters.dueDateRange!.end
      );
    }

    if (filters.amountRange) {
      instances = instances.filter(i => {
        if (!i.totalAmount) return true;
        if (filters.amountRange!.min !== undefined && i.totalAmount < filters.amountRange!.min) return false;
        if (filters.amountRange!.max !== undefined && i.totalAmount > filters.amountRange!.max) return false;
        return true;
      });
    }

    return instances.sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());
  }

  // Private helper methods
  private async processNextStep(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow
  ): Promise<ApprovalProcessingResult> {
    const currentStep = workflow.steps.find(s => s.id === instance.currentStepId);
    if (!currentStep) {
      throw new Error('Current step not found in workflow');
    }

    // Check auto-approval conditions
    if (currentStep.autoApproval.enabled && await this.checkAutoApprovalConditions(instance, currentStep)) {
      return await this.executeAutoApproval(instance, workflow, currentStep);
    }

    // Assign step to approvers
    const assignedTo = await this.resolveApprovers(currentStep.approvers, instance);
    
    // Add to step history
    instance.stepHistory.push({
      stepId: currentStep.id,
      stepName: currentStep.name,
      stepNumber: currentStep.stepNumber,
      assignedTo,
      status: 'PENDING',
      assignedAt: new Date(),
      action: 'APPROVE'
    });

    // Update instance status
    instance.status = 'IN_PROGRESS';
    instance.updatedAt = new Date();

    // Schedule reminders
    await this.scheduleReminders(instance, currentStep, assignedTo);

    // Send notifications
    const notifications = await this.sendStepNotifications(instance, currentStep, assignedTo);

    return {
      success: true,
      instance,
      nextStep: {
        stepId: currentStep.id,
        stepName: currentStep.name,
        assignedTo
      },
      notifications
    };
  }

  private async executeApprovalAction(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow,
    action: ApprovalAction
  ): Promise<ApprovalProcessingResult> {
    const currentStep = workflow.steps.find(s => s.id === action.stepId);
    if (!currentStep) {
      throw new Error('Step not found');
    }

    // Update step history
    const historyEntry = instance.stepHistory.find(h => 
      h.stepId === action.stepId && !h.completedAt
    );
    
    if (historyEntry) {
      historyEntry.completedAt = new Date();
      historyEntry.completedBy = action.approverId;
      historyEntry.completedByName = action.approverName;
      historyEntry.action = action.action;
      historyEntry.comments = action.comments;
      historyEntry.status = action.action === 'APPROVE' ? 'APPROVED' : 
                           action.action === 'REJECT' ? 'REJECTED' : 'ESCALATED';
    }

    // Process action
    switch (action.action) {
      case 'APPROVE':
        return await this.processApproval(instance, workflow, currentStep);
      
      case 'REJECT':
        return await this.processRejection(instance, workflow, action);
      
      case 'ESCALATE':
        return await this.processEscalation(instance, workflow, currentStep, action);
      
      case 'DELEGATE':
        return await this.processDelegation(instance, workflow, action);
      
      case 'REQUEST_INFO':
        return await this.processInfoRequest(instance, workflow, action);
      
      default:
        throw new Error(`Unsupported action: ${action.action}`);
    }
  }

  private async processApproval(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow,
    currentStep: any
  ): Promise<ApprovalProcessingResult> {
    // Check if all required approvers have approved
    const requiredApprovers = currentStep.approvers.filter(a => a.required);
    const approvedCount = instance.stepHistory.filter(h => 
      h.stepId === currentStep.id && h.action === 'APPROVE'
    ).length;

    const needsAllApprovers = workflow.settings.requireAllApprovers;
    const hasAllApprovals = needsAllApprovers ? 
      approvedCount >= requiredApprovers.length : 
      approvedCount >= 1;

    if (!hasAllApprovals) {
      // Still waiting for more approvals
      return {
        success: true,
        instance,
        notifications: []
      };
    }

    // Move to next step or complete
    const nextStepNumber = currentStep.stepNumber + 1;
    const nextStep = workflow.steps.find(s => s.stepNumber === nextStepNumber);

    if (nextStep) {
      // Move to next step
      instance.currentStepId = nextStep.id;
      instance.currentStepNumber = nextStep.stepNumber;
      instance.updatedAt = new Date();

      return await this.processNextStep(instance, workflow);
    } else {
      // Final approval
      instance.status = 'APPROVED';
      instance.completedAt = new Date();
      instance.updatedAt = new Date();

      // Send completion notifications
      const notifications = await this.sendCompletionNotifications(instance, 'APPROVED');

      return {
        success: true,
        instance,
        finalStatus: 'APPROVED',
        notifications
      };
    }
  }

  private async processRejection(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow,
    action: ApprovalAction
  ): Promise<ApprovalProcessingResult> {
    instance.status = 'REJECTED';
    instance.completedAt = new Date();
    instance.updatedAt = new Date();

    // Send rejection notifications
    const notifications = await this.sendCompletionNotifications(instance, 'REJECTED', action.comments);

    return {
      success: true,
      instance,
      finalStatus: 'REJECTED',
      notifications
    };
  }

  private async processEscalation(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow,
    currentStep: any,
    action: ApprovalAction
  ): Promise<ApprovalProcessingResult> {
    if (!currentStep.escalation.enabled) {
      throw new Error('Escalation not enabled for this step');
    }

    // Update instance status
    instance.status = 'ESCALATED';
    instance.updatedAt = new Date();

    // Assign to escalation targets
    const escalationTargets = await this.resolveApprovers(currentStep.escalation.escalateTo, instance);
    
    // Add escalation to step history
    instance.stepHistory.push({
      stepId: currentStep.id,
      stepName: `${currentStep.name} (Escalated)`,
      stepNumber: currentStep.stepNumber,
      assignedTo: escalationTargets,
      status: 'PENDING',
      assignedAt: new Date(),
      action: 'APPROVE',
      escalationLevel: 1
    });

    // Send escalation notifications
    const notifications = await this.sendEscalationNotifications(instance, currentStep, escalationTargets);

    return {
      success: true,
      instance,
      nextStep: {
        stepId: currentStep.id,
        stepName: `${currentStep.name} (Escalated)`,
        assignedTo: escalationTargets
      },
      notifications
    };
  }

  private async processDelegation(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow,
    action: ApprovalAction
  ): Promise<ApprovalProcessingResult> {
    if (!workflow.settings.allowDelegation || !action.delegateTo) {
      throw new Error('Delegation not allowed or delegate not specified');
    }

    const delegation = await this.delegateApproval(
      instance.organizationId,
      instance.id,
      action.stepId,
      action.approverId,
      action.approverName,
      action.delegateTo.userId,
      action.delegateTo.userName,
      action.delegateTo.reason
    );

    return {
      success: true,
      instance,
      notifications: [{
        recipientId: action.delegateTo.userId,
        type: 'DELEGATION',
        message: `Approval delegated to you by ${action.approverName}`
      }]
    };
  }

  private async processInfoRequest(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow,
    action: ApprovalAction
  ): Promise<ApprovalProcessingResult> {
    if (!action.requestedInfo) {
      throw new Error('Requested information not specified');
    }

    // Update instance to pending info
    instance.status = 'PENDING';
    instance.updatedAt = new Date();

    // Send info request notification
    const notifications = [{
      recipientId: instance.requesterId,
      type: 'INFO_REQUEST',
      message: `Additional information requested: ${action.requestedInfo.questions.join(', ')}`
    }];

    return {
      success: true,
      instance,
      notifications
    };
  }

  private async validateApprovalAction(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow,
    action: ApprovalAction
  ): Promise<void> {
    // Check if instance is in valid state
    if (instance.status === 'APPROVED' || instance.status === 'REJECTED' || instance.status === 'WITHDRAWN') {
      throw new Error('Cannot perform action on completed approval');
    }

    // Check if step is current
    if (instance.currentStepId !== action.stepId) {
      throw new Error('Action not allowed for current step');
    }

    // Check if user is authorized approver
    const currentStep = workflow.steps.find(s => s.id === action.stepId);
    if (!currentStep) {
      throw new Error('Step not found');
    }

    const isAuthorized = await this.isUserAuthorizedForStep(action.approverId, currentStep, instance);
    if (!isAuthorized) {
      throw new Error('User not authorized to perform this action');
    }

    // Check if action is valid for step
    const validActions = ['APPROVE', 'REJECT', 'ESCALATE'];
    if (workflow.settings.allowDelegation) {
      validActions.push('DELEGATE');
    }
    validActions.push('REQUEST_INFO');

    if (!validActions.includes(action.action)) {
      throw new Error(`Action ${action.action} not allowed for this step`);
    }
  }

  private async checkAutoApprovalConditions(instance: ApprovalInstance, step: any): Promise<boolean> {
    const conditions = step.autoApproval.conditions;
    if (!conditions) return false;

    // Check amount threshold
    if (conditions.belowAmount && instance.totalAmount && instance.totalAmount >= conditions.belowAmount) {
      return false;
    }

    // Check trusted vendors
    if (conditions.trustedVendors && conditions.trustedVendors.length > 0) {
      const vendor = instance.metadata.customFields?.vendor;
      if (!vendor || !conditions.trustedVendors.includes(vendor)) {
        return false;
      }
    }

    // Check specific categories
    if (conditions.specificCategories && conditions.specificCategories.length > 0) {
      const category = instance.metadata.customFields?.category;
      if (!category || !conditions.specificCategories.includes(category)) {
        return false;
      }
    }

    // Check recurring expenses
    if (conditions.recurringExpenses) {
      const isRecurring = instance.metadata.customFields?.isRecurring;
      if (!isRecurring) {
        return false;
      }
    }

    return true;
  }

  private async executeAutoApproval(
    instance: ApprovalInstance,
    workflow: ApprovalWorkflow,
    step: any
  ): Promise<ApprovalProcessingResult> {
    // Add auto-approval to step history
    instance.stepHistory.push({
      stepId: step.id,
      stepName: step.name,
      stepNumber: step.stepNumber,
      assignedTo: [{ type: 'USER', identifier: 'system', name: 'Auto-Approval System' }],
      status: 'APPROVED',
      assignedAt: new Date(),
      completedAt: new Date(),
      completedBy: 'system',
      completedByName: 'Auto-Approval System',
      action: 'APPROVE',
      comments: 'Automatically approved based on configured conditions'
    });

    // Process as normal approval
    return await this.processApproval(instance, workflow, step);
  }

  private async resolveApprovers(approvers: any[], instance: ApprovalInstance): Promise<Array<{
    type: 'USER' | 'ROLE';
    identifier: string;
    name: string;
  }>> {
    const resolved = [];

    for (const approver of approvers) {
      switch (approver.type) {
        case 'USER':
          resolved.push({
            type: 'USER',
            identifier: approver.identifier,
            name: approver.name
          });
          break;
        
        case 'ROLE':
          resolved.push({
            type: 'ROLE',
            identifier: approver.identifier,
            name: approver.name
          });
          break;
        
        case 'MANAGER':
          // In production, would resolve actual manager
          resolved.push({
            type: 'USER',
            identifier: `manager_${instance.requesterId}`,
            name: 'Direct Manager'
          });
          break;
        
        default:
          resolved.push({
            type: 'USER',
            identifier: approver.identifier,
            name: approver.name
          });
      }
    }

    return resolved;
  }

  private async isUserAuthorizedForStep(userId: string, step: any, instance: ApprovalInstance): Promise<boolean> {
    // Check if user is in assigned approvers
    const assignedApprovers = await this.resolveApprovers(step.approvers, instance);
    return assignedApprovers.some(a => a.identifier === userId);
  }

  private calculatePriority(amount?: number, entityType?: string): ApprovalInstance['priority'] {
    if (amount && amount > 10000) return 'URGENT';
    if (amount && amount > 5000) return 'HIGH';
    if (entityType === 'TRAVEL') return 'HIGH';
    return 'NORMAL';
  }

  private calculateDueDate(timeoutHours: number): Date {
    return new Date(Date.now() + timeoutHours * 60 * 60 * 1000);
  }

  private async updateApprovalInstance(organizationId: string, instance: ApprovalInstance): Promise<void> {
    const instances = this.approvalInstances.get(organizationId) || [];
    const index = instances.findIndex(i => i.id === instance.id);
    if (index !== -1) {
      instances[index] = instance;
      this.approvalInstances.set(organizationId, instances);
    }
  }

  private async getInstancesByFilters(organizationId: string, filters: any): Promise<ApprovalInstance[]> {
    return await this.getApprovalInstances(organizationId, filters);
  }

  private async scheduleReminders(instance: ApprovalInstance, step: any, assignedTo: any[]): Promise<void> {
    if (!step.notifications.onReminder) return;

    const reminderInterval = step.notifications.reminderIntervalHours;
    const reminders = this.reminders.get(instance.organizationId) || [];

    for (const approver of assignedTo) {
      const reminder: ApprovalReminder = {
        id: this.generateId(),
        instanceId: instance.id,
        stepId: step.id,
        approverId: approver.identifier,
        approverName: approver.name,
        reminderType: 'INITIAL',
        scheduledAt: new Date(Date.now() + reminderInterval * 60 * 60 * 1000),
        status: 'PENDING',
        attemptCount: 0,
        maxAttempts: 3,
        message: `Reminder: You have a pending approval for ${instance.entityType} #${instance.entityId}`,
        channels: ['EMAIL', 'IN_APP']
      };

      reminders.push(reminder);
    }

    this.reminders.set(instance.organizationId, reminders);
  }

  private async sendStepNotifications(instance: ApprovalInstance, step: any, assignedTo: any[]): Promise<any[]> {
    const notifications = [];

    if (step.notifications.onAssignment) {
      for (const approver of assignedTo) {
        await this.sendNotification(instance.organizationId, {
          instanceId: instance.id,
          type: 'ASSIGNMENT',
          recipientId: approver.identifier,
          recipientName: approver.name,
          message: `You have been assigned an approval task for ${instance.entityType} #${instance.entityId}`,
          method: 'EMAIL',
          priority: instance.priority
        });

        notifications.push({
          recipientId: approver.identifier,
          type: 'ASSIGNMENT',
          message: 'Approval task assigned'
        });
      }
    }

    return notifications;
  }

  private async sendCompletionNotifications(instance: ApprovalInstance, status: string, comments?: string): Promise<any[]> {
    const notifications = [];

    // Notify requester
    await this.sendNotification(instance.organizationId, {
      instanceId: instance.id,
      type: 'COMPLETION',
      recipientId: instance.requesterId,
      recipientName: instance.requesterName,
      message: `Your ${instance.entityType} request has been ${status.toLowerCase()}${comments ? `. Comments: ${comments}` : ''}`,
      method: 'EMAIL',
      priority: 'NORMAL'
    });

    notifications.push({
      recipientId: instance.requesterId,
      type: 'COMPLETION',
      message: `Request ${status.toLowerCase()}`
    });

    return notifications;
  }

  private async sendEscalationNotifications(instance: ApprovalInstance, step: any, escalationTargets: any[]): Promise<any[]> {
    const notifications = [];

    for (const target of escalationTargets) {
      await this.sendNotification(instance.organizationId, {
        instanceId: instance.id,
        type: 'ESCALATION',
        recipientId: target.identifier,
        recipientName: target.name,
        message: `Escalated approval required for ${instance.entityType} #${instance.entityId}`,
        method: 'EMAIL',
        priority: 'HIGH'
      });

      notifications.push({
        recipientId: target.identifier,
        type: 'ESCALATION',
        message: 'Escalated approval required'
      });
    }

    return notifications;
  }

  private async notifyWithdrawal(instance: ApprovalInstance, reason: string): Promise<any[]> {
    const notifications = [];

    // Find current approvers
    const currentStepHistory = instance.stepHistory.filter(h => 
      h.stepId === instance.currentStepId && !h.completedAt
    );

    for (const history of currentStepHistory) {
      for (const approver of history.assignedTo) {
        await this.sendNotification(instance.organizationId, {
          instanceId: instance.id,
          type: 'WITHDRAWAL',
          recipientId: approver.identifier,
          recipientName: approver.name,
          message: `Approval request for ${instance.entityType} #${instance.entityId} has been withdrawn. Reason: ${reason}`,
          method: 'EMAIL',
          priority: 'NORMAL'
        });

        notifications.push({
          recipientId: approver.identifier,
          type: 'WITHDRAWAL',
          message: 'Approval request withdrawn'
        });
      }
    }

    return notifications;
  }

  private async sendNotification(organizationId: string, notification: any): Promise<void> {
    // In production, would use actual notification service
    console.log(`Notification sent to ${notification.recipientName}: ${notification.message}`);
  }

  private async cancelReminders(instanceId: string): Promise<void> {
    // Cancel all pending reminders for this instance
    for (const [orgId, reminders] of this.reminders.entries()) {
      const updatedReminders = reminders.map(r => 
        r.instanceId === instanceId ? { ...r, status: 'CANCELLED' as const } : r
      );
      this.reminders.set(orgId, updatedReminders);
    }
  }

  private startProcessingQueue(): void {
    // Start background processing queue
    setInterval(() => {
      if (!this.isProcessing && this.processingQueue.length > 0) {
        this.processQueuedInstances();
      }
    }, 5000); // Check every 5 seconds
  }

  private startReminderProcessor(): void {
    // Start reminder processing
    setInterval(() => {
      this.processReminders();
    }, 60000); // Check every minute
  }

  private startEscalationProcessor(): void {
    // Start escalation processing
    setInterval(() => {
      this.processEscalations();
    }, 300000); // Check every 5 minutes
  }

  private async processQueuedInstances(): Promise<void> {
    // Process queued instances
    this.isProcessing = true;
    try {
      while (this.processingQueue.length > 0) {
        const instance = this.processingQueue.shift();
        if (instance) {
          // Process instance
          console.log(`Processing queued instance: ${instance.id}`);
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }

  private async processReminders(): Promise<void> {
    const now = new Date();
    
    for (const [orgId, reminders] of this.reminders.entries()) {
      for (const reminder of reminders) {
        if (reminder.status === 'PENDING' && reminder.scheduledAt <= now) {
          try {
            await this.sendNotification(orgId, {
              instanceId: reminder.instanceId,
              type: 'REMINDER',
              recipientId: reminder.approverId,
              recipientName: reminder.approverName,
              message: reminder.message,
              method: 'EMAIL',
              priority: 'NORMAL'
            });

            reminder.status = 'SENT';
            reminder.attemptCount++;
            
            // Schedule next reminder if needed
            if (reminder.attemptCount < reminder.maxAttempts) {
              const nextReminder = { ...reminder };
              nextReminder.id = this.generateId();
              nextReminder.reminderType = 'FOLLOW_UP';
              nextReminder.scheduledAt = new Date(now.getTime() + 24 * 60 * 60 * 1000); // 24 hours later
              nextReminder.status = 'PENDING';
              reminders.push(nextReminder);
            }
          } catch (error) {
            reminder.status = 'FAILED';
            console.error('Failed to send reminder:', error);
          }
        }
      }
    }
  }

  private async processEscalations(): Promise<void> {
    const now = new Date();
    
    for (const [orgId, instances] of this.approvalInstances.entries()) {
      for (const instance of instances) {
        if (instance.status === 'IN_PROGRESS' && instance.dueDate < now) {
          try {
            const workflow = await this.workflowService.getWorkflowById(orgId, instance.workflowId);
            if (workflow) {
              const currentStep = workflow.steps.find(s => s.id === instance.currentStepId);
              if (currentStep && currentStep.escalation.enabled) {
                // Auto-escalate
                await this.processEscalation(instance, workflow, currentStep, {
                  instanceId: instance.id,
                  stepId: instance.currentStepId,
                  approverId: 'system',
                  approverName: 'Auto-Escalation System',
                  action: 'ESCALATE',
                  comments: 'Automatically escalated due to timeout'
                });
              }
            }
          } catch (error) {
            console.error('Failed to process escalation:', error);
          }
        }
      }
    }
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
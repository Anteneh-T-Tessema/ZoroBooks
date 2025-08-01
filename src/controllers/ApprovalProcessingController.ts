import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ApprovalProcessingService, ApprovalAction, BulkApprovalRequest } from '../services/ApprovalProcessingService';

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

export class ApprovalProcessingController {
  private processingService: ApprovalProcessingService;

  constructor(private em: EntityManager) {
    this.processingService = new ApprovalProcessingService(em);
  }

  async startApprovalProcess(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const {
        entityType,
        entityId,
        requesterName,
        entityData
      } = req.body;

      // Validate required fields
      if (!entityType) {
        res.status(400).json({
          success: false,
          error: 'Entity type is required'
        });
        return;
      }

      if (!entityId) {
        res.status(400).json({
          success: false,
          error: 'Entity ID is required'
        });
        return;
      }

      // Validate entity type
      const validEntityTypes = ['EXPENSE', 'INVOICE', 'PURCHASE_ORDER', 'TRAVEL', 'MILEAGE'];
      if (!validEntityTypes.includes(entityType)) {
        res.status(400).json({
          success: false,
          error: `Invalid entity type. Must be one of: ${validEntityTypes.join(', ')}`
        });
        return;
      }

      // Set defaults
      const requesterId = userId;
      const finalRequesterName = requesterName || 'Unknown User';
      const finalEntityData = entityData || {};

      const result = await this.processingService.startApprovalProcess(
        organizationId,
        entityType,
        entityId,
        requesterId,
        finalRequesterName,
        finalEntityData
      );

      res.status(201).json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error starting approval process:', error);
      
      if (error.message.includes('No applicable') || error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('required') || error.message.includes('Invalid')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to start approval process'
        });
      }
    }
  }

  async processApprovalAction(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { instanceId } = req.params;
      const {
        stepId,
        action,
        comments,
        delegateTo,
        requestedInfo
      } = req.body;

      // Validate required fields
      if (!stepId) {
        res.status(400).json({
          success: false,
          error: 'Step ID is required'
        });
        return;
      }

      if (!action) {
        res.status(400).json({
          success: false,
          error: 'Action is required'
        });
        return;
      }

      // Validate action
      const validActions = ['APPROVE', 'REJECT', 'ESCALATE', 'DELEGATE', 'REQUEST_INFO'];
      if (!validActions.includes(action)) {
        res.status(400).json({
          success: false,
          error: `Invalid action. Must be one of: ${validActions.join(', ')}`
        });
        return;
      }

      // Validate delegation data if action is DELEGATE
      if (action === 'DELEGATE') {
        if (!delegateTo || !delegateTo.userId || !delegateTo.userName) {
          res.status(400).json({
            success: false,
            error: 'Delegate information is required for delegation action'
          });
          return;
        }
      }

      // Validate info request data if action is REQUEST_INFO
      if (action === 'REQUEST_INFO') {
        if (!requestedInfo || !requestedInfo.questions || requestedInfo.questions.length === 0) {
          res.status(400).json({
            success: false,
            error: 'Questions are required for info request action'
          });
          return;
        }
      }

      const approvalAction: ApprovalAction = {
        instanceId,
        stepId,
        approverId: userId,
        approverName: req.user?.email || 'Unknown User',
        action,
        comments,
        delegateTo,
        requestedInfo: requestedInfo ? {
          questions: requestedInfo.questions,
          dueDate: requestedInfo.dueDate ? new Date(requestedInfo.dueDate) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        } : undefined
      };

      const result = await this.processingService.processApprovalAction(organizationId, approvalAction);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error processing approval action:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('not authorized') || error.message.includes('not allowed')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('required') || error.message.includes('Invalid')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to process approval action'
        });
      }
    }
  }

  async processBulkApproval(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const {
        instanceIds,
        action,
        comments,
        applyToAll,
        filters
      } = req.body;

      // Validate required fields
      if (!action) {
        res.status(400).json({
          success: false,
          error: 'Action is required'
        });
        return;
      }

      // Validate action
      const validActions = ['APPROVE', 'REJECT'];
      if (!validActions.includes(action)) {
        res.status(400).json({
          success: false,
          error: `Invalid action. Must be one of: ${validActions.join(', ')}`
        });
        return;
      }

      if (!applyToAll && (!instanceIds || instanceIds.length === 0)) {
        res.status(400).json({
          success: false,
          error: 'Instance IDs are required when not applying to all'
        });
        return;
      }

      // Convert date strings in filters
      const processedFilters = filters ? {
        ...filters,
        submittedDateRange: filters.submittedDateRange ? {
          start: new Date(filters.submittedDateRange.start),
          end: new Date(filters.submittedDateRange.end)
        } : undefined
      } : undefined;

      const bulkRequest: BulkApprovalRequest = {
        instanceIds: instanceIds || [],
        action,
        approverId: userId,
        approverName: req.user?.email || 'Unknown User',
        comments,
        applyToAll: applyToAll || false,
        filters: processedFilters
      };

      const result = await this.processingService.processBulkApproval(organizationId, bulkRequest);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error processing bulk approval:', error);
      
      if (error.message.includes('required') || error.message.includes('Invalid')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to process bulk approval'
        });
      }
    }
  }

  async delegateApproval(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { instanceId } = req.params;
      const {
        stepId,
        toUserId,
        toUserName,
        reason,
        expiresAt
      } = req.body;

      // Validate required fields
      if (!stepId) {
        res.status(400).json({
          success: false,
          error: 'Step ID is required'
        });
        return;
      }

      if (!toUserId) {
        res.status(400).json({
          success: false,
          error: 'Delegate user ID is required'
        });
        return;
      }

      if (!toUserName) {
        res.status(400).json({
          success: false,
          error: 'Delegate user name is required'
        });
        return;
      }

      if (!reason) {
        res.status(400).json({
          success: false,
          error: 'Delegation reason is required'
        });
        return;
      }

      const delegation = await this.processingService.delegateApproval(
        organizationId,
        instanceId,
        stepId,
        userId,
        req.user?.email || 'Unknown User',
        toUserId,
        toUserName,
        reason,
        expiresAt ? new Date(expiresAt) : undefined
      );

      res.json({
        success: true,
        data: delegation
      });

    } catch (error) {
      console.error('Error delegating approval:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('not allowed')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('required')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to delegate approval'
        });
      }
    }
  }

  async withdrawApproval(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { instanceId } = req.params;
      const { reason } = req.body;

      // Validate required fields
      if (!reason) {
        res.status(400).json({
          success: false,
          error: 'Withdrawal reason is required'
        });
        return;
      }

      const result = await this.processingService.withdrawApproval(
        organizationId,
        instanceId,
        userId,
        reason
      );

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error withdrawing approval:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('not allowed') || error.message.includes('Only the')) {
        res.status(403).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('Cannot withdraw')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to withdraw approval'
        });
      }
    }
  }

  async getApprovalInstance(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { instanceId } = req.params;

      const instance = await this.processingService.getApprovalInstance(organizationId, instanceId);

      if (!instance) {
        res.status(404).json({
          success: false,
          error: 'Approval instance not found'
        });
        return;
      }

      res.json({
        success: true,
        data: instance
      });

    } catch (error) {
      console.error('Error getting approval instance:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get approval instance'
      });
    }
  }

  async getApprovalInstances(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const {
        status,
        entityType,
        requesterId,
        currentStepId,
        priority,
        assignedToMe,
        dueDateStart,
        dueDateEnd,
        amountMin,
        amountMax,
        page = 1,
        limit = 20
      } = req.query;

      const filters: any = {};

      if (status) {
        filters.status = status as string;
      }

      if (entityType) {
        filters.entityType = entityType as string;
      }

      if (requesterId) {
        filters.requesterId = requesterId as string;
      }

      if (currentStepId) {
        filters.currentStepId = currentStepId as string;
      }

      if (priority) {
        filters.priority = priority as string;
      }

      if (assignedToMe === 'true') {
        filters.assignedToUser = userId;
      }

      if (dueDateStart && dueDateEnd) {
        filters.dueDateRange = {
          start: new Date(dueDateStart as string),
          end: new Date(dueDateEnd as string)
        };
      }

      if (amountMin || amountMax) {
        filters.amountRange = {};
        if (amountMin) filters.amountRange.min = parseFloat(amountMin as string);
        if (amountMax) filters.amountRange.max = parseFloat(amountMax as string);
      }

      const instances = await this.processingService.getApprovalInstances(organizationId, filters);

      // Apply pagination
      const startIndex = (Number(page) - 1) * Number(limit);
      const endIndex = startIndex + Number(limit);
      const paginatedInstances = instances.slice(startIndex, endIndex);

      res.json({
        success: true,
        data: paginatedInstances,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total: instances.length,
          totalPages: Math.ceil(instances.length / Number(limit))
        }
      });

    } catch (error) {
      console.error('Error getting approval instances:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get approval instances'
      });
    }
  }

  async getMyApprovals(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const {
        status,
        entityType,
        priority,
        page = 1,
        limit = 20
      } = req.query;

      const filters: any = {
        assignedToUser: userId
      };

      if (status) {
        filters.status = status as string;
      }

      if (entityType) {
        filters.entityType = entityType as string;
      }

      if (priority) {
        filters.priority = priority as string;
      }

      const instances = await this.processingService.getApprovalInstances(organizationId, filters);

      // Apply pagination
      const startIndex = (Number(page) - 1) * Number(limit);
      const endIndex = startIndex + Number(limit);
      const paginatedInstances = instances.slice(startIndex, endIndex);

      res.json({
        success: true,
        data: paginatedInstances,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total: instances.length,
          totalPages: Math.ceil(instances.length / Number(limit))
        }
      });

    } catch (error) {
      console.error('Error getting my approvals:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get my approvals'
      });
    }
  }

  async getMySubmissions(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const {
        status,
        entityType,
        priority,
        page = 1,
        limit = 20
      } = req.query;

      const filters: any = {
        requesterId: userId
      };

      if (status) {
        filters.status = status as string;
      }

      if (entityType) {
        filters.entityType = entityType as string;
      }

      if (priority) {
        filters.priority = priority as string;
      }

      const instances = await this.processingService.getApprovalInstances(organizationId, filters);

      // Apply pagination
      const startIndex = (Number(page) - 1) * Number(limit);
      const endIndex = startIndex + Number(limit);
      const paginatedInstances = instances.slice(startIndex, endIndex);

      res.json({
        success: true,
        data: paginatedInstances,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total: instances.length,
          totalPages: Math.ceil(instances.length / Number(limit))
        }
      });

    } catch (error) {
      console.error('Error getting my submissions:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get my submissions'
      });
    }
  }

  async getApprovalStats(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { period = '30' } = req.query;

      const days = parseInt(period as string);
      const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      const endDate = new Date();

      const allInstances = await this.processingService.getApprovalInstances(organizationId, {
        dueDateRange: { start: startDate, end: endDate }
      });

      const myApprovals = await this.processingService.getApprovalInstances(organizationId, {
        assignedToUser: userId,
        dueDateRange: { start: startDate, end: endDate }
      });

      const mySubmissions = await this.processingService.getApprovalInstances(organizationId, {
        requesterId: userId,
        dueDateRange: { start: startDate, end: endDate }
      });

      const stats = {
        period: `${days} days`,
        overview: {
          totalInstances: allInstances.length,
          pendingInstances: allInstances.filter(i => i.status === 'PENDING' || i.status === 'IN_PROGRESS').length,
          approvedInstances: allInstances.filter(i => i.status === 'APPROVED').length,
          rejectedInstances: allInstances.filter(i => i.status === 'REJECTED').length,
          escalatedInstances: allInstances.filter(i => i.status === 'ESCALATED').length
        },
        myApprovals: {
          total: myApprovals.length,
          pending: myApprovals.filter(i => i.status === 'PENDING' || i.status === 'IN_PROGRESS').length,
          completed: myApprovals.filter(i => i.status === 'APPROVED' || i.status === 'REJECTED').length,
          overdue: myApprovals.filter(i => 
            (i.status === 'PENDING' || i.status === 'IN_PROGRESS') && 
            i.dueDate < new Date()
          ).length
        },
        mySubmissions: {
          total: mySubmissions.length,
          pending: mySubmissions.filter(i => i.status === 'PENDING' || i.status === 'IN_PROGRESS').length,
          approved: mySubmissions.filter(i => i.status === 'APPROVED').length,
          rejected: mySubmissions.filter(i => i.status === 'REJECTED').length
        },
        byEntityType: this.groupByEntityType(allInstances),
        byPriority: this.groupByPriority(allInstances)
      };

      res.json({
        success: true,
        data: stats
      });

    } catch (error) {
      console.error('Error getting approval stats:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get approval statistics'
      });
    }
  }

  private groupByEntityType(instances: any[]): Record<string, number> {
    const grouped: Record<string, number> = {};
    instances.forEach(instance => {
      grouped[instance.entityType] = (grouped[instance.entityType] || 0) + 1;
    });
    return grouped;
  }

  private groupByPriority(instances: any[]): Record<string, number> {
    const grouped: Record<string, number> = {};
    instances.forEach(instance => {
      grouped[instance.priority] = (grouped[instance.priority] || 0) + 1;
    });
    return grouped;
  }
}
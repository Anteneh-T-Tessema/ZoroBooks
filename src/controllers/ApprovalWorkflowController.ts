import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ApprovalWorkflowService } from '../services/ApprovalWorkflowService';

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

export class ApprovalWorkflowController {
  private workflowService: ApprovalWorkflowService;

  constructor(private em: EntityManager) {
    this.workflowService = new ApprovalWorkflowService(em);
  }

  async createWorkflow(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const workflowData = {
        ...req.body,
        organizationId
      };

      // Validate required fields
      if (!workflowData.name) {
        res.status(400).json({
          success: false,
          error: 'Workflow name is required'
        });
        return;
      }

      if (!workflowData.workflowType) {
        res.status(400).json({
          success: false,
          error: 'Workflow type is required'
        });
        return;
      }

      if (!workflowData.steps || workflowData.steps.length === 0) {
        res.status(400).json({
          success: false,
          error: 'At least one approval step is required'
        });
        return;
      }

      // Validate workflow type
      const validWorkflowTypes = ['EXPENSE', 'INVOICE', 'PURCHASE_ORDER', 'TRAVEL', 'MILEAGE', 'CUSTOM'];
      if (!validWorkflowTypes.includes(workflowData.workflowType)) {
        res.status(400).json({
          success: false,
          error: `Invalid workflow type. Must be one of: ${validWorkflowTypes.join(', ')}`
        });
        return;
      }

      // Set defaults
      workflowData.version = 1;
      workflowData.isActive = workflowData.isActive ?? true;
      workflowData.isDefault = workflowData.isDefault ?? false;
      workflowData.priority = workflowData.priority ?? 1;
      workflowData.applicabilityRules = workflowData.applicabilityRules || {};
      workflowData.settings = workflowData.settings || {
        allowParallelApprovals: false,
        requireAllApprovers: true,
        allowDelegation: true,
        allowWithdrawal: true,
        autoAdvanceOnApproval: true,
        skipWeekends: true,
        businessHoursOnly: false,
        timeZone: 'UTC'
      };
      workflowData.sla = workflowData.sla || {
        totalTimeoutHours: 120,
        stepTimeoutHours: 48,
        escalationEnabled: true
      };
      workflowData.effectiveDate = workflowData.effectiveDate ? new Date(workflowData.effectiveDate) : new Date();
      workflowData.createdBy = userId;

      const workflow = await this.workflowService.createWorkflow(workflowData, userId);

      res.status(201).json({
        success: true,
        data: workflow
      });

    } catch (error) {
      console.error('Error creating workflow:', error);
      
      if (error.message.includes('required') || error.message.includes('must be') || error.message.includes('already exists')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to create workflow'
        });
      }
    }
  }

  async updateWorkflow(req: Request, res: Response): Promise<void> {
    try {
      const { workflowId } = req.params;
      const { organizationId, userId } = req.user as any;
      const updates = req.body;

      // Convert date strings to Date objects
      if (updates.effectiveDate && typeof updates.effectiveDate === 'string') {
        updates.effectiveDate = new Date(updates.effectiveDate);
      }
      if (updates.expiryDate && typeof updates.expiryDate === 'string') {
        updates.expiryDate = new Date(updates.expiryDate);
      }

      const updatedWorkflow = await this.workflowService.updateWorkflow(
        workflowId,
        updates,
        userId,
        organizationId
      );

      res.json({
        success: true,
        data: updatedWorkflow
      });

    } catch (error) {
      console.error('Error updating workflow:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Workflow not found'
        });
      } else if (error.message.includes('required') || error.message.includes('must be')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to update workflow'
        });
      }
    }
  }

  async getWorkflows(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const {
        workflowType,
        isActive,
        isDefault
      } = req.query;

      const filters: any = {};

      if (workflowType) {
        filters.workflowType = workflowType as string;
      }

      if (isActive !== undefined) {
        filters.isActive = isActive === 'true';
      }

      if (isDefault !== undefined) {
        filters.isDefault = isDefault === 'true';
      }

      const workflows = await this.workflowService.getWorkflows(organizationId, filters);

      res.json({
        success: true,
        data: workflows
      });

    } catch (error) {
      console.error('Error getting workflows:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get workflows'
      });
    }
  }

  async getWorkflow(req: Request, res: Response): Promise<void> {
    try {
      const { workflowId } = req.params;
      const { organizationId } = req.user as any;

      const workflow = await this.workflowService.getWorkflowById(organizationId, workflowId);

      if (!workflow) {
        res.status(404).json({
          success: false,
          error: 'Workflow not found'
        });
        return;
      }

      res.json({
        success: true,
        data: workflow
      });

    } catch (error) {
      console.error('Error getting workflow:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get workflow'
      });
    }
  }

  async findApplicableWorkflow(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const entityData = req.body;

      // Validate required fields
      if (!entityData.entityType) {
        res.status(400).json({
          success: false,
          error: 'Entity type is required'
        });
        return;
      }

      // Validate entity type
      const validEntityTypes = ['EXPENSE', 'INVOICE', 'PURCHASE_ORDER', 'TRAVEL', 'MILEAGE'];
      if (!validEntityTypes.includes(entityData.entityType)) {
        res.status(400).json({
          success: false,
          error: `Invalid entity type. Must be one of: ${validEntityTypes.join(', ')}`
        });
        return;
      }

      const workflow = await this.workflowService.findApplicableWorkflow(organizationId, entityData);

      if (!workflow) {
        res.status(404).json({
          success: false,
          error: 'No applicable workflow found'
        });
        return;
      }

      res.json({
        success: true,
        data: workflow
      });

    } catch (error) {
      console.error('Error finding applicable workflow:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to find applicable workflow'
      });
    }
  }

  async getWorkflowTemplates(req: Request, res: Response): Promise<void> {
    try {
      const {
        category,
        industryType,
        companySize,
        workflowType,
        tags
      } = req.query;

      const filters: any = {};

      if (category) {
        filters.category = category as string;
      }

      if (industryType) {
        filters.industryType = industryType as string;
      }

      if (companySize) {
        filters.companySize = companySize as string;
      }

      if (workflowType) {
        filters.workflowType = workflowType as string;
      }

      if (tags) {
        filters.tags = (tags as string).split(',').map(tag => tag.trim());
      }

      const templates = await this.workflowService.getWorkflowTemplates(filters);

      res.json({
        success: true,
        data: templates
      });

    } catch (error) {
      console.error('Error getting workflow templates:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get workflow templates'
      });
    }
  }

  async createWorkflowFromTemplate(req: Request, res: Response): Promise<void> {
    try {
      const { templateId } = req.params;
      const { organizationId, userId } = req.user as any;
      const customizations = req.body;

      // Validate required fields
      if (!customizations.name) {
        res.status(400).json({
          success: false,
          error: 'Workflow name is required'
        });
        return;
      }

      const workflow = await this.workflowService.createWorkflowFromTemplate(
        organizationId,
        templateId,
        customizations,
        userId
      );

      res.status(201).json({
        success: true,
        data: workflow
      });

    } catch (error) {
      console.error('Error creating workflow from template:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Template not found'
        });
      } else if (error.message.includes('required') || error.message.includes('must be')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to create workflow from template'
        });
      }
    }
  }

  async analyzeWorkflowPerformance(req: Request, res: Response): Promise<void> {
    try {
      const { workflowId } = req.params;
      const { organizationId } = req.user as any;
      const { startDate, endDate } = req.query;

      // Validate date parameters
      if (!startDate || !endDate) {
        res.status(400).json({
          success: false,
          error: 'Start date and end date are required'
        });
        return;
      }

      const start = new Date(startDate as string);
      const end = new Date(endDate as string);

      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        res.status(400).json({
          success: false,
          error: 'Invalid date format'
        });
        return;
      }

      if (start >= end) {
        res.status(400).json({
          success: false,
          error: 'Start date must be before end date'
        });
        return;
      }

      const analytics = await this.workflowService.analyzeWorkflowPerformance(
        organizationId,
        workflowId,
        start,
        end
      );

      res.json({
        success: true,
        data: analytics
      });

    } catch (error) {
      console.error('Error analyzing workflow performance:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Workflow not found'
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to analyze workflow performance'
        });
      }
    }
  }

  async deactivateWorkflow(req: Request, res: Response): Promise<void> {
    try {
      const { workflowId } = req.params;
      const { organizationId, userId } = req.user as any;

      const updatedWorkflow = await this.workflowService.updateWorkflow(
        workflowId,
        { isActive: false },
        userId,
        organizationId
      );

      res.json({
        success: true,
        message: 'Workflow deactivated successfully',
        data: updatedWorkflow
      });

    } catch (error) {
      console.error('Error deactivating workflow:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Workflow not found'
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to deactivate workflow'
        });
      }
    }
  }

  async activateWorkflow(req: Request, res: Response): Promise<void> {
    try {
      const { workflowId } = req.params;
      const { organizationId, userId } = req.user as any;

      const updatedWorkflow = await this.workflowService.updateWorkflow(
        workflowId,
        { isActive: true },
        userId,
        organizationId
      );

      res.json({
        success: true,
        message: 'Workflow activated successfully',
        data: updatedWorkflow
      });

    } catch (error) {
      console.error('Error activating workflow:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: 'Workflow not found'
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to activate workflow'
        });
      }
    }
  }
}
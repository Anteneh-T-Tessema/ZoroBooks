import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ProjectAllocationService, AllocationRequest, Project, CostCenter, Department, AllocationRule, BudgetLimit } from '../services/ProjectAllocationService';

export class ProjectAllocationController {
  private allocationService: ProjectAllocationService;

  constructor(private em: EntityManager) {
    this.allocationService = new ProjectAllocationService(em);
  }

  async allocateExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const allocationRequest: AllocationRequest = req.body;

      // Validate request
      if (!allocationRequest.expenseId) {
        res.status(400).json({
          success: false,
          error: 'Expense ID is required'
        });
        return;
      }

      if (!allocationRequest.allocations || allocationRequest.allocations.length === 0) {
        // Allow empty allocations for auto-allocation
        allocationRequest.allocations = [];
      }

      // Validate allocation percentages if provided
      if (allocationRequest.allocations.length > 0) {
        const totalPercentage = allocationRequest.allocations.reduce((sum, alloc) => sum + alloc.percentage, 0);
        if (Math.abs(totalPercentage - 100) > 0.01) {
          res.status(400).json({
            success: false,
            error: `Allocation percentages must sum to 100%, got ${totalPercentage}%`
          });
          return;
        }

        // Validate each allocation has at least one target
        for (const allocation of allocationRequest.allocations) {
          if (!allocation.projectId && !allocation.costCenterId && !allocation.departmentId) {
            res.status(400).json({
              success: false,
              error: 'Each allocation must specify at least one target (project, cost center, or department)'
            });
            return;
          }
        }
      }

      const result = await this.allocationService.allocateExpense(
        allocationRequest,
        userId,
        organizationId
      );

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error allocating expense:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('Budget violations') || error.message.includes('percentages must sum')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to allocate expense'
        });
      }
    }
  }

  async createProject(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const projectData = {
        ...req.body,
        organizationId,
        createdBy: userId
      };

      // Validate required fields
      if (!projectData.name) {
        res.status(400).json({
          success: false,
          error: 'Project name is required'
        });
        return;
      }

      if (!projectData.code) {
        res.status(400).json({
          success: false,
          error: 'Project code is required'
        });
        return;
      }

      if (!projectData.managerId) {
        res.status(400).json({
          success: false,
          error: 'Project manager is required'
        });
        return;
      }

      if (!projectData.startDate) {
        res.status(400).json({
          success: false,
          error: 'Project start date is required'
        });
        return;
      }

      if (!projectData.currency) {
        res.status(400).json({
          success: false,
          error: 'Project currency is required'
        });
        return;
      }

      // Convert date strings to Date objects
      if (typeof projectData.startDate === 'string') {
        projectData.startDate = new Date(projectData.startDate);
      }
      if (projectData.endDate && typeof projectData.endDate === 'string') {
        projectData.endDate = new Date(projectData.endDate);
      }

      // Set defaults
      projectData.status = projectData.status || 'ACTIVE';
      projectData.isBillable = projectData.isBillable ?? false;
      projectData.costCenterIds = projectData.costCenterIds || [];
      projectData.tags = projectData.tags || [];
      projectData.customFields = projectData.customFields || {};

      const project = await this.allocationService.createProject(projectData, userId);

      res.status(201).json({
        success: true,
        data: project
      });

    } catch (error) {
      console.error('Error creating project:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to create project'
      });
    }
  }

  async createCostCenter(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const costCenterData = {
        ...req.body,
        organizationId,
        createdBy: userId
      };

      // Validate required fields
      if (!costCenterData.name) {
        res.status(400).json({
          success: false,
          error: 'Cost center name is required'
        });
        return;
      }

      if (!costCenterData.code) {
        res.status(400).json({
          success: false,
          error: 'Cost center code is required'
        });
        return;
      }

      if (!costCenterData.type) {
        res.status(400).json({
          success: false,
          error: 'Cost center type is required'
        });
        return;
      }

      if (!costCenterData.currency) {
        res.status(400).json({
          success: false,
          error: 'Cost center currency is required'
        });
        return;
      }

      // Validate type
      const validTypes = ['DEPARTMENT', 'PROJECT', 'PRODUCT', 'LOCATION', 'CUSTOM'];
      if (!validTypes.includes(costCenterData.type)) {
        res.status(400).json({
          success: false,
          error: `Invalid cost center type. Must be one of: ${validTypes.join(', ')}`
        });
        return;
      }

      // Set defaults
      costCenterData.status = costCenterData.status || 'ACTIVE';
      costCenterData.tags = costCenterData.tags || [];
      costCenterData.customFields = costCenterData.customFields || {};

      const costCenter = await this.allocationService.createCostCenter(costCenterData, userId);

      res.status(201).json({
        success: true,
        data: costCenter
      });

    } catch (error) {
      console.error('Error creating cost center:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to create cost center'
      });
    }
  }

  async createAllocationRule(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const ruleData = {
        ...req.body,
        organizationId,
        createdBy: userId
      };

      // Validate required fields
      if (!ruleData.name) {
        res.status(400).json({
          success: false,
          error: 'Rule name is required'
        });
        return;
      }

      if (!ruleData.conditions || !Array.isArray(ruleData.conditions) || ruleData.conditions.length === 0) {
        res.status(400).json({
          success: false,
          error: 'At least one condition is required'
        });
        return;
      }

      if (!ruleData.allocations || !Array.isArray(ruleData.allocations) || ruleData.allocations.length === 0) {
        res.status(400).json({
          success: false,
          error: 'At least one allocation is required'
        });
        return;
      }

      // Validate allocation percentages
      const totalPercentage = ruleData.allocations.reduce((sum: number, alloc: any) => sum + alloc.percentage, 0);
      if (Math.abs(totalPercentage - 100) > 0.01) {
        res.status(400).json({
          success: false,
          error: `Allocation percentages must sum to 100%, got ${totalPercentage}%`
        });
        return;
      }

      // Set defaults
      ruleData.priority = ruleData.priority || 100;
      ruleData.isActive = ruleData.isActive ?? true;

      const rule = await this.allocationService.createAllocationRule(ruleData, userId);

      res.status(201).json({
        success: true,
        data: rule
      });

    } catch (error) {
      console.error('Error creating allocation rule:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to create allocation rule'
      });
    }
  }

  async createBudgetLimit(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const limitData = {
        ...req.body,
        organizationId,
        createdBy: userId
      };

      // Validate required fields
      if (!limitData.entityType) {
        res.status(400).json({
          success: false,
          error: 'Entity type is required'
        });
        return;
      }

      if (!limitData.entityId) {
        res.status(400).json({
          success: false,
          error: 'Entity ID is required'
        });
        return;
      }

      if (!limitData.limitType) {
        res.status(400).json({
          success: false,
          error: 'Limit type is required'
        });
        return;
      }

      if (!limitData.amount || limitData.amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Limit amount must be positive'
        });
        return;
      }

      if (!limitData.currency) {
        res.status(400).json({
          success: false,
          error: 'Currency is required'
        });
        return;
      }

      // Validate entity type
      const validEntityTypes = ['PROJECT', 'COST_CENTER', 'DEPARTMENT'];
      if (!validEntityTypes.includes(limitData.entityType)) {
        res.status(400).json({
          success: false,
          error: `Invalid entity type. Must be one of: ${validEntityTypes.join(', ')}`
        });
        return;
      }

      // Validate limit type
      const validLimitTypes = ['TOTAL', 'MONTHLY', 'QUARTERLY', 'YEARLY', 'CATEGORY'];
      if (!validLimitTypes.includes(limitData.limitType)) {
        res.status(400).json({
          success: false,
          error: `Invalid limit type. Must be one of: ${validLimitTypes.join(', ')}`
        });
        return;
      }

      // Convert date strings to Date objects if period is provided
      if (limitData.period) {
        if (limitData.period.startDate && typeof limitData.period.startDate === 'string') {
          limitData.period.startDate = new Date(limitData.period.startDate);
        }
        if (limitData.period.endDate && typeof limitData.period.endDate === 'string') {
          limitData.period.endDate = new Date(limitData.period.endDate);
        }
      }

      // Set defaults
      limitData.warningThreshold = limitData.warningThreshold || 80;
      limitData.isActive = limitData.isActive ?? true;
      limitData.notifications = limitData.notifications || { warningEmails: [], limitEmails: [] };

      const limit = await this.allocationService.createBudgetLimit(limitData, userId);

      res.status(201).json({
        success: true,
        data: limit
      });

    } catch (error) {
      console.error('Error creating budget limit:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to create budget limit'
      });
    }
  }

  async getBudgetTrackingReport(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { entityType, entityId } = req.params;
      const { startDate, endDate } = req.query;

      // Validate entity type
      const validEntityTypes = ['PROJECT', 'COST_CENTER', 'DEPARTMENT'];
      if (!validEntityTypes.includes(entityType.toUpperCase())) {
        res.status(400).json({
          success: false,
          error: `Invalid entity type. Must be one of: ${validEntityTypes.join(', ')}`
        });
        return;
      }

      // Parse dates if provided
      let parsedStartDate: Date | undefined;
      let parsedEndDate: Date | undefined;

      if (startDate) {
        parsedStartDate = new Date(startDate as string);
        if (isNaN(parsedStartDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid start date format'
          });
          return;
        }
      }

      if (endDate) {
        parsedEndDate = new Date(endDate as string);
        if (isNaN(parsedEndDate.getTime())) {
          res.status(400).json({
            success: false,
            error: 'Invalid end date format'
          });
          return;
        }
      }

      const report = await this.allocationService.getBudgetTrackingReport(
        entityType.toUpperCase() as 'PROJECT' | 'COST_CENTER' | 'DEPARTMENT',
        entityId,
        organizationId,
        parsedStartDate,
        parsedEndDate
      );

      res.json({
        success: true,
        data: report
      });

    } catch (error) {
      console.error('Error getting budget tracking report:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to generate budget tracking report'
        });
      }
    }
  }

  async getAllocationAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { timeframe = 'month' } = req.query;

      // Validate timeframe
      const validTimeframes = ['month', 'quarter', 'year'];
      if (!validTimeframes.includes(timeframe as string)) {
        res.status(400).json({
          success: false,
          error: `Invalid timeframe. Must be one of: ${validTimeframes.join(', ')}`
        });
        return;
      }

      const analytics = await this.allocationService.getAllocationAnalytics(
        organizationId,
        timeframe as 'month' | 'quarter' | 'year'
      );

      res.json({
        success: true,
        data: analytics
      });

    } catch (error) {
      console.error('Error getting allocation analytics:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get allocation analytics'
      });
    }
  }

  async getProjects(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { status, clientId, managerId, limit = 50, offset = 0 } = req.query;

      // In production, this would query the database
      // For now, return mock data
      const projects = [
        {
          id: 'proj-alpha',
          organizationId,
          name: 'Project Alpha',
          code: 'ALPHA',
          description: 'Strategic initiative for Q1',
          clientId: 'client-acme',
          managerId: 'manager-001',
          status: 'ACTIVE',
          startDate: new Date('2024-01-01'),
          endDate: new Date('2024-12-31'),
          budget: 100000,
          currency: 'USD',
          isBillable: true,
          billableRate: 150
        }
      ];

      // Apply filters
      let filteredProjects = projects;
      
      if (status) {
        filteredProjects = filteredProjects.filter(p => p.status === status);
      }
      
      if (clientId) {
        filteredProjects = filteredProjects.filter(p => p.clientId === clientId);
      }
      
      if (managerId) {
        filteredProjects = filteredProjects.filter(p => p.managerId === managerId);
      }

      // Apply pagination
      const startIndex = parseInt(offset as string);
      const pageSize = Math.min(parseInt(limit as string), 100);
      const paginatedProjects = filteredProjects.slice(startIndex, startIndex + pageSize);

      res.json({
        success: true,
        data: {
          projects: paginatedProjects,
          total: filteredProjects.length,
          page: Math.floor(startIndex / pageSize) + 1,
          pageSize,
          hasMore: startIndex + pageSize < filteredProjects.length
        }
      });

    } catch (error) {
      console.error('Error getting projects:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get projects'
      });
    }
  }

  async getCostCenters(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { status, type, departmentId, limit = 50, offset = 0 } = req.query;

      // In production, this would query the database
      const costCenters = [
        {
          id: 'cc-001',
          organizationId,
          name: 'Engineering Operations',
          code: 'ENG-OPS',
          description: 'Engineering operational expenses',
          departmentId: 'dept-engineering',
          type: 'DEPARTMENT',
          status: 'ACTIVE',
          budget: 50000,
          currency: 'USD',
          budgetPeriod: 'QUARTERLY'
        }
      ];

      // Apply filters
      let filteredCostCenters = costCenters;
      
      if (status) {
        filteredCostCenters = filteredCostCenters.filter(cc => cc.status === status);
      }
      
      if (type) {
        filteredCostCenters = filteredCostCenters.filter(cc => cc.type === type);
      }
      
      if (departmentId) {
        filteredCostCenters = filteredCostCenters.filter(cc => cc.departmentId === departmentId);
      }

      // Apply pagination
      const startIndex = parseInt(offset as string);
      const pageSize = Math.min(parseInt(limit as string), 100);
      const paginatedCostCenters = filteredCostCenters.slice(startIndex, startIndex + pageSize);

      res.json({
        success: true,
        data: {
          costCenters: paginatedCostCenters,
          total: filteredCostCenters.length,
          page: Math.floor(startIndex / pageSize) + 1,
          pageSize,
          hasMore: startIndex + pageSize < filteredCostCenters.length
        }
      });

    } catch (error) {
      console.error('Error getting cost centers:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get cost centers'
      });
    }
  }

  async getAllocationRules(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { isActive, limit = 50, offset = 0 } = req.query;

      // In production, this would query the database
      const rules = [
        {
          id: 'rule-001',
          organizationId,
          name: 'Engineering Department Auto-Allocation',
          description: 'Automatically allocate engineering expenses to operations cost center',
          priority: 100,
          isActive: true,
          conditions: [
            {
              field: 'departmentId',
              operator: 'equals',
              value: 'dept-engineering',
              weight: 1.0
            }
          ],
          allocations: [
            {
              costCenterId: 'cc-001',
              percentage: 100,
              isBillable: false
            }
          ],
          createdAt: new Date()
        }
      ];

      // Apply filters
      let filteredRules = rules;
      
      if (isActive !== undefined) {
        const activeFilter = isActive === 'true';
        filteredRules = filteredRules.filter(rule => rule.isActive === activeFilter);
      }

      // Apply pagination
      const startIndex = parseInt(offset as string);
      const pageSize = Math.min(parseInt(limit as string), 100);
      const paginatedRules = filteredRules.slice(startIndex, startIndex + pageSize);

      res.json({
        success: true,
        data: {
          rules: paginatedRules,
          total: filteredRules.length,
          page: Math.floor(startIndex / pageSize) + 1,
          pageSize,
          hasMore: startIndex + pageSize < filteredRules.length
        }
      });

    } catch (error) {
      console.error('Error getting allocation rules:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get allocation rules'
      });
    }
  }

  async getBudgetLimits(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { entityType, entityId, isActive, limit = 50, offset = 0 } = req.query;

      // In production, this would query the database
      const limits = [
        {
          id: 'limit-001',
          organizationId,
          entityType: 'PROJECT',
          entityId: 'proj-alpha',
          limitType: 'QUARTERLY',
          amount: 25000,
          currency: 'USD',
          warningThreshold: 80,
          isActive: true,
          notifications: {
            warningEmails: ['manager@company.com'],
            limitEmails: ['finance@company.com']
          },
          createdAt: new Date()
        }
      ];

      // Apply filters
      let filteredLimits = limits;
      
      if (entityType) {
        filteredLimits = filteredLimits.filter(limit => limit.entityType === entityType);
      }
      
      if (entityId) {
        filteredLimits = filteredLimits.filter(limit => limit.entityId === entityId);
      }
      
      if (isActive !== undefined) {
        const activeFilter = isActive === 'true';
        filteredLimits = filteredLimits.filter(limit => limit.isActive === activeFilter);
      }

      // Apply pagination
      const startIndex = parseInt(offset as string);
      const pageSize = Math.min(parseInt(limit as string), 100);
      const paginatedLimits = filteredLimits.slice(startIndex, startIndex + pageSize);

      res.json({
        success: true,
        data: {
          limits: paginatedLimits,
          total: filteredLimits.length,
          page: Math.floor(startIndex / pageSize) + 1,
          pageSize,
          hasMore: startIndex + pageSize < filteredLimits.length
        }
      });

    } catch (error) {
      console.error('Error getting budget limits:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get budget limits'
      });
    }
  }
}
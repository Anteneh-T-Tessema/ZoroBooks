import { EntityManager } from '@mikro-orm/core';
import { Expense } from '../models/Expense';
import { AuditLogService } from './AuditLogService';

export interface Project {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  description?: string;
  clientId?: string;
  managerId: string;
  departmentId?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'COMPLETED' | 'ON_HOLD';
  startDate: Date;
  endDate?: Date;
  budget?: number;
  currency: string;
  billableRate?: number;
  isBillable: boolean;
  costCenterIds: string[];
  tags: string[];
  customFields: Record<string, any>;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface CostCenter {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  description?: string;
  departmentId?: string;
  managerId?: string;
  parentCostCenterId?: string;
  type: 'DEPARTMENT' | 'PROJECT' | 'PRODUCT' | 'LOCATION' | 'CUSTOM';
  status: 'ACTIVE' | 'INACTIVE';
  budget?: number;
  currency: string;
  budgetPeriod?: 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
  accountCode?: string;
  glAccount?: string;
  tags: string[];
  customFields: Record<string, any>;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Department {
  id: string;
  organizationId: string;
  name: string;
  code: string;
  description?: string;
  managerId?: string;
  parentDepartmentId?: string;
  costCenterIds: string[];
  budget?: number;
  currency: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AllocationRule {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  priority: number;
  isActive: boolean;
  conditions: Array<{
    field: 'employeeId' | 'departmentId' | 'categoryId' | 'merchantName' | 'amount' | 'location' | 'customField';
    operator: 'equals' | 'contains' | 'in' | 'greater_than' | 'less_than' | 'between';
    value: any;
    weight: number;
  }>;
  allocations: Array<{
    projectId?: string;
    costCenterId?: string;
    departmentId?: string;
    percentage: number;
    isBillable?: boolean;
    billableRate?: number;
  }>;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface BudgetLimit {
  id: string;
  organizationId: string;
  entityType: 'PROJECT' | 'COST_CENTER' | 'DEPARTMENT';
  entityId: string;
  limitType: 'TOTAL' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'CATEGORY';
  categoryId?: string;
  amount: number;
  currency: string;
  period?: {
    startDate: Date;
    endDate: Date;
  };
  warningThreshold: number; // Percentage (e.g., 80 for 80%)
  isActive: boolean;
  notifications: {
    warningEmails: string[];
    limitEmails: string[];
  };
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AllocationRequest {
  expenseId: string;
  allocations: Array<{
    projectId?: string;
    costCenterId?: string;
    departmentId?: string;
    percentage: number;
    amount?: number;
    isBillable?: boolean;
    billableRate?: number;
    notes?: string;
  }>;
  reason?: string;
  overrideBudgetLimits?: boolean;
}

export interface AllocationResult {
  expenseId: string;
  totalAmount: number;
  allocations: Array<{
    id: string;
    projectId?: string;
    projectName?: string;
    costCenterId?: string;
    costCenterName?: string;
    departmentId?: string;
    departmentName?: string;
    percentage: number;
    amount: number;
    isBillable: boolean;
    billableRate?: number;
    budgetImpact: {
      remainingBudget?: number;
      utilizationPercentage?: number;
      isOverBudget: boolean;
      warningTriggered: boolean;
    };
  }>;
  budgetViolations: Array<{
    entityType: string;
    entityId: string;
    entityName: string;
    limitType: string;
    limitAmount: number;
    currentSpend: number;
    projectedSpend: number;
    overageAmount: number;
  }>;
  warnings: string[];
  autoAppliedRules: string[];
}

export interface BudgetTrackingReport {
  entityType: 'PROJECT' | 'COST_CENTER' | 'DEPARTMENT';
  entityId: string;
  entityName: string;
  period: {
    startDate: Date;
    endDate: Date;
  };
  budget: {
    total: number;
    currency: string;
    period: string;
  };
  spending: {
    total: number;
    byCategory: Record<string, number>;
    byMonth: Array<{
      month: string;
      amount: number;
    }>;
    reimbursable: number;
    billable: number;
  };
  utilization: {
    percentage: number;
    remainingBudget: number;
    projectedOverage: number;
    daysRemaining: number;
    burnRate: number; // Per day
  };
  topExpenses: Array<{
    expenseId: string;
    merchantName: string;
    amount: number;
    date: Date;
    employeeName: string;
  }>;
  alerts: Array<{
    type: 'WARNING' | 'LIMIT_EXCEEDED' | 'PROJECTION';
    message: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
  }>;
}

export class ProjectAllocationService {
  private auditLogService: AuditLogService;
  private projects: Map<string, Project[]> = new Map();
  private costCenters: Map<string, CostCenter[]> = new Map();
  private departments: Map<string, Department[]> = new Map();
  private allocationRules: Map<string, AllocationRule[]> = new Map();
  private budgetLimits: Map<string, BudgetLimit[]> = new Map();

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.initializeTestData();
  }

  async allocateExpense(
    request: AllocationRequest,
    allocatedBy: string,
    organizationId: string
  ): Promise<AllocationResult> {
    try {
      // Get the expense
      const expense = await this.em.findOne(Expense, {
        id: request.expenseId,
        organizationId
      });

      if (!expense) {
        throw new Error('Expense not found');
      }

      // Validate allocation percentages
      const totalPercentage = request.allocations.reduce((sum, alloc) => sum + alloc.percentage, 0);
      if (Math.abs(totalPercentage - 100) > 0.01) {
        throw new Error(`Allocation percentages must sum to 100%, got ${totalPercentage}%`);
      }

      // Apply automatic allocation rules if no manual allocations provided
      let finalAllocations = request.allocations;
      const autoAppliedRules: string[] = [];

      if (request.allocations.length === 0) {
        const autoAllocations = await this.applyAllocationRules(expense, organizationId);
        finalAllocations = autoAllocations.allocations;
        autoAppliedRules.push(...autoAllocations.appliedRules);
      }

      // Process each allocation
      const processedAllocations = [];
      const budgetViolations = [];
      const warnings = [];

      for (const allocation of finalAllocations) {
        const amount = allocation.amount || (expense.totalAmount * allocation.percentage / 100);
        
        // Get entity details
        const entityDetails = await this.getEntityDetails(
          allocation.projectId,
          allocation.costCenterId,
          allocation.departmentId,
          organizationId
        );

        // Check budget limits
        const budgetCheck = await this.checkBudgetLimits(
          allocation.projectId || allocation.costCenterId || allocation.departmentId!,
          amount,
          organizationId,
          expense.expenseDate
        );

        if (budgetCheck.violations.length > 0 && !request.overrideBudgetLimits) {
          budgetViolations.push(...budgetCheck.violations);
        }

        if (budgetCheck.warnings.length > 0) {
          warnings.push(...budgetCheck.warnings);
        }

        // Determine billable status and rate
        const isBillable = allocation.isBillable ?? entityDetails.isBillable ?? false;
        const billableRate = allocation.billableRate ?? entityDetails.billableRate;

        processedAllocations.push({
          id: this.generateId(),
          projectId: allocation.projectId,
          projectName: entityDetails.projectName,
          costCenterId: allocation.costCenterId,
          costCenterName: entityDetails.costCenterName,
          departmentId: allocation.departmentId,
          departmentName: entityDetails.departmentName,
          percentage: allocation.percentage,
          amount,
          isBillable,
          billableRate,
          budgetImpact: budgetCheck.impact
        });
      }

      // Stop if there are budget violations and override is not allowed
      if (budgetViolations.length > 0 && !request.overrideBudgetLimits) {
        throw new Error(`Budget violations detected: ${budgetViolations.map(v => v.entityName).join(', ')}`);
      }

      // Update expense with allocation information
      expense.projectId = processedAllocations.find(a => a.projectId)?.projectId;
      expense.costCenterId = processedAllocations.find(a => a.costCenterId)?.costCenterId;
      expense.departmentId = processedAllocations.find(a => a.departmentId)?.departmentId;
      expense.isBillable = processedAllocations.some(a => a.isBillable);
      expense.allocationData = {
        allocations: processedAllocations,
        allocatedBy,
        allocatedAt: new Date(),
        reason: request.reason
      };
      expense.lastModifiedBy = allocatedBy;
      expense.updatedAt = new Date();

      await this.em.persistAndFlush(expense);

      // Update budget tracking
      await this.updateBudgetTracking(processedAllocations, expense.expenseDate, organizationId);

      // Send notifications for budget warnings
      await this.sendBudgetNotifications(budgetViolations, warnings, organizationId);

      const result: AllocationResult = {
        expenseId: request.expenseId,
        totalAmount: expense.totalAmount,
        allocations: processedAllocations,
        budgetViolations,
        warnings,
        autoAppliedRules
      };

      // Log the allocation
      await this.auditLogService.logAction({
        organizationId,
        userId: allocatedBy,
        userEmail: '',
        action: 'EXPENSE_ALLOCATED',
        resource: 'EXPENSE',
        resourceId: expense.id,
        details: {
          totalAmount: expense.totalAmount,
          allocationsCount: processedAllocations.length,
          budgetViolations: budgetViolations.length,
          warnings: warnings.length,
          autoAppliedRules: autoAppliedRules.length,
          reason: request.reason
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: budgetViolations.length > 0 ? 'HIGH' : 'LOW',
        category: 'PROJECT_ALLOCATION',
        success: true
      });

      return result;

    } catch (error) {
      // Log the failure
      await this.auditLogService.logAction({
        organizationId,
        userId: allocatedBy,
        userEmail: '',
        action: 'EXPENSE_ALLOCATION_FAILED',
        resource: 'EXPENSE',
        resourceId: request.expenseId,
        details: {
          error: error.message,
          allocationsCount: request.allocations.length
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'PROJECT_ALLOCATION',
        success: false
      });

      throw error;
    }
  }

  async createProject(
    projectData: Omit<Project, 'id' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<Project> {
    const project: Project = {
      ...projectData,
      id: this.generateId(),
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // Validate project data
    await this.validateProjectData(project);

    // Store project (in production, this would be in database)
    const orgProjects = this.projects.get(project.organizationId) || [];
    orgProjects.push(project);
    this.projects.set(project.organizationId, orgProjects);

    // Log project creation
    await this.auditLogService.logAction({
      organizationId: project.organizationId,
      userId: createdBy,
      userEmail: '',
      action: 'PROJECT_CREATED',
      resource: 'PROJECT',
      resourceId: project.id,
      details: {
        name: project.name,
        code: project.code,
        budget: project.budget,
        isBillable: project.isBillable,
        clientId: project.clientId
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'PROJECT_MANAGEMENT',
      success: true
    });

    return project;
  }

  async createCostCenter(
    costCenterData: Omit<CostCenter, 'id' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<CostCenter> {
    const costCenter: CostCenter = {
      ...costCenterData,
      id: this.generateId(),
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // Validate cost center data
    await this.validateCostCenterData(costCenter);

    // Store cost center
    const orgCostCenters = this.costCenters.get(costCenter.organizationId) || [];
    orgCostCenters.push(costCenter);
    this.costCenters.set(costCenter.organizationId, orgCostCenters);

    // Log cost center creation
    await this.auditLogService.logAction({
      organizationId: costCenter.organizationId,
      userId: createdBy,
      userEmail: '',
      action: 'COST_CENTER_CREATED',
      resource: 'COST_CENTER',
      resourceId: costCenter.id,
      details: {
        name: costCenter.name,
        code: costCenter.code,
        type: costCenter.type,
        budget: costCenter.budget,
        departmentId: costCenter.departmentId
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'COST_CENTER_MANAGEMENT',
      success: true
    });

    return costCenter;
  }

  async createAllocationRule(
    ruleData: Omit<AllocationRule, 'id' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<AllocationRule> {
    const rule: AllocationRule = {
      ...ruleData,
      id: this.generateId(),
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // Validate rule data
    await this.validateAllocationRule(rule);

    // Store rule
    const orgRules = this.allocationRules.get(rule.organizationId) || [];
    orgRules.push(rule);
    orgRules.sort((a, b) => b.priority - a.priority); // Sort by priority descending
    this.allocationRules.set(rule.organizationId, orgRules);

    // Log rule creation
    await this.auditLogService.logAction({
      organizationId: rule.organizationId,
      userId: createdBy,
      userEmail: '',
      action: 'ALLOCATION_RULE_CREATED',
      resource: 'ALLOCATION_RULE',
      resourceId: rule.id,
      details: {
        name: rule.name,
        priority: rule.priority,
        conditionsCount: rule.conditions.length,
        allocationsCount: rule.allocations.length
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'ALLOCATION_RULES',
      success: true
    });

    return rule;
  }

  async createBudgetLimit(
    limitData: Omit<BudgetLimit, 'id' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<BudgetLimit> {
    const limit: BudgetLimit = {
      ...limitData,
      id: this.generateId(),
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // Validate budget limit data
    await this.validateBudgetLimit(limit);

    // Store limit
    const orgLimits = this.budgetLimits.get(limit.organizationId) || [];
    orgLimits.push(limit);
    this.budgetLimits.set(limit.organizationId, orgLimits);

    // Log limit creation
    await this.auditLogService.logAction({
      organizationId: limit.organizationId,
      userId: createdBy,
      userEmail: '',
      action: 'BUDGET_LIMIT_CREATED',
      resource: 'BUDGET_LIMIT',
      resourceId: limit.id,
      details: {
        entityType: limit.entityType,
        entityId: limit.entityId,
        limitType: limit.limitType,
        amount: limit.amount,
        warningThreshold: limit.warningThreshold
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'BUDGET_MANAGEMENT',
      success: true
    });

    return limit;
  }

  async getBudgetTrackingReport(
    entityType: 'PROJECT' | 'COST_CENTER' | 'DEPARTMENT',
    entityId: string,
    organizationId: string,
    startDate?: Date,
    endDate?: Date
  ): Promise<BudgetTrackingReport> {
    // Set default date range if not provided
    const now = new Date();
    const defaultStartDate = startDate || new Date(now.getFullYear(), now.getMonth(), 1);
    const defaultEndDate = endDate || new Date(now.getFullYear(), now.getMonth() + 1, 0);

    // Get entity details
    const entity = await this.getEntityById(entityType, entityId, organizationId);
    if (!entity) {
      throw new Error(`${entityType} not found`);
    }

    // Get expenses for this entity in the date range
    const expenses = await this.getExpensesForEntity(
      entityType,
      entityId,
      organizationId,
      defaultStartDate,
      defaultEndDate
    );

    // Calculate spending metrics
    const totalSpending = expenses.reduce((sum, exp) => sum + exp.totalAmount, 0);
    const reimbursableSpending = expenses
      .filter(exp => exp.isReimbursable)
      .reduce((sum, exp) => sum + exp.totalAmount, 0);
    const billableSpending = expenses
      .filter(exp => exp.isBillable)
      .reduce((sum, exp) => sum + exp.totalAmount, 0);

    // Group by category
    const spendingByCategory = expenses.reduce((acc, exp) => {
      const category = exp.categoryId || 'uncategorized';
      acc[category] = (acc[category] || 0) + exp.totalAmount;
      return acc;
    }, {} as Record<string, number>);

    // Group by month
    const spendingByMonth = this.groupExpensesByMonth(expenses, defaultStartDate, defaultEndDate);

    // Calculate utilization
    const budget = entity.budget || 0;
    const utilizationPercentage = budget > 0 ? (totalSpending / budget) * 100 : 0;
    const remainingBudget = budget - totalSpending;
    const daysInPeriod = Math.ceil((defaultEndDate.getTime() - defaultStartDate.getTime()) / (1000 * 60 * 60 * 24));
    const daysElapsed = Math.ceil((now.getTime() - defaultStartDate.getTime()) / (1000 * 60 * 60 * 24));
    const daysRemaining = Math.max(0, daysInPeriod - daysElapsed);
    const burnRate = daysElapsed > 0 ? totalSpending / daysElapsed : 0;
    const projectedOverage = daysRemaining > 0 ? (burnRate * daysRemaining) - remainingBudget : 0;

    // Get top expenses
    const topExpenses = expenses
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 10)
      .map(exp => ({
        expenseId: exp.id,
        merchantName: exp.merchantName,
        amount: exp.totalAmount,
        date: exp.expenseDate,
        employeeName: `Employee ${exp.employeeId}` // Would get actual name from employee service
      }));

    // Generate alerts
    const alerts = [];
    if (utilizationPercentage >= 100) {
      alerts.push({
        type: 'LIMIT_EXCEEDED' as const,
        message: `Budget exceeded by ${(utilizationPercentage - 100).toFixed(1)}%`,
        severity: 'HIGH' as const
      });
    } else if (utilizationPercentage >= 80) {
      alerts.push({
        type: 'WARNING' as const,
        message: `Budget utilization at ${utilizationPercentage.toFixed(1)}%`,
        severity: 'MEDIUM' as const
      });
    }

    if (projectedOverage > 0) {
      alerts.push({
        type: 'PROJECTION' as const,
        message: `Projected to exceed budget by $${projectedOverage.toFixed(2)}`,
        severity: 'MEDIUM' as const
      });
    }

    return {
      entityType,
      entityId,
      entityName: entity.name,
      period: {
        startDate: defaultStartDate,
        endDate: defaultEndDate
      },
      budget: {
        total: budget,
        currency: entity.currency,
        period: entity.budgetPeriod || 'MONTHLY'
      },
      spending: {
        total: totalSpending,
        byCategory: spendingByCategory,
        byMonth: spendingByMonth,
        reimbursable: reimbursableSpending,
        billable: billableSpending
      },
      utilization: {
        percentage: utilizationPercentage,
        remainingBudget,
        projectedOverage: Math.max(0, projectedOverage),
        daysRemaining,
        burnRate
      },
      topExpenses,
      alerts
    };
  }

  async getAllocationAnalytics(
    organizationId: string,
    timeframe: 'month' | 'quarter' | 'year' = 'month'
  ): Promise<{
    summary: {
      totalAllocatedAmount: number;
      totalBillableAmount: number;
      projectCount: number;
      costCenterCount: number;
      averageAllocationPerExpense: number;
    };
    projectBreakdown: Array<{
      projectId: string;
      projectName: string;
      totalAllocated: number;
      billableAmount: number;
      expenseCount: number;
      utilizationPercentage: number;
    }>;
    costCenterBreakdown: Array<{
      costCenterId: string;
      costCenterName: string;
      totalAllocated: number;
      expenseCount: number;
      utilizationPercentage: number;
    }>;
    departmentBreakdown: Array<{
      departmentId: string;
      departmentName: string;
      totalAllocated: number;
      expenseCount: number;
    }>;
    trends: Array<{
      period: string;
      totalAllocated: number;
      billableAmount: number;
      projectCount: number;
    }>;
  }> {
    // Get date range based on timeframe
    const now = new Date();
    const startDate = new Date();
    
    switch (timeframe) {
      case 'month':
        startDate.setMonth(now.getMonth() - 1);
        break;
      case 'quarter':
        startDate.setMonth(now.getMonth() - 3);
        break;
      case 'year':
        startDate.setFullYear(now.getFullYear() - 1);
        break;
    }

    // Get all allocated expenses in the timeframe
    const expenses = await this.em.find(Expense, {
      organizationId,
      expenseDate: { $gte: startDate, $lte: now },
      allocationData: { $exists: true }
    });

    // Calculate summary metrics
    const totalAllocatedAmount = expenses.reduce((sum, exp) => sum + exp.totalAmount, 0);
    const totalBillableAmount = expenses
      .filter(exp => exp.isBillable)
      .reduce((sum, exp) => sum + exp.totalAmount, 0);
    
    const projectIds = new Set(expenses.map(exp => exp.projectId).filter(Boolean));
    const costCenterIds = new Set(expenses.map(exp => exp.costCenterId).filter(Boolean));
    
    const averageAllocationPerExpense = expenses.length > 0 ? totalAllocatedAmount / expenses.length : 0;

    // Project breakdown
    const projectBreakdown = await this.calculateProjectBreakdown(expenses, organizationId);
    
    // Cost center breakdown
    const costCenterBreakdown = await this.calculateCostCenterBreakdown(expenses, organizationId);
    
    // Department breakdown
    const departmentBreakdown = await this.calculateDepartmentBreakdown(expenses, organizationId);
    
    // Trends
    const trends = this.calculateAllocationTrends(expenses, timeframe);

    return {
      summary: {
        totalAllocatedAmount,
        totalBillableAmount,
        projectCount: projectIds.size,
        costCenterCount: costCenterIds.size,
        averageAllocationPerExpense
      },
      projectBreakdown,
      costCenterBreakdown,
      departmentBreakdown,
      trends
    };
  }

  private async applyAllocationRules(
    expense: Expense,
    organizationId: string
  ): Promise<{ allocations: any[]; appliedRules: string[] }> {
    const orgRules = this.allocationRules.get(organizationId) || [];
    const appliedRules: string[] = [];
    
    for (const rule of orgRules) {
      if (!rule.isActive) continue;
      
      const matches = await this.evaluateRuleConditions(rule, expense);
      if (matches) {
        appliedRules.push(rule.name);
        return {
          allocations: rule.allocations.map(alloc => ({
            projectId: alloc.projectId,
            costCenterId: alloc.costCenterId,
            departmentId: alloc.departmentId,
            percentage: alloc.percentage,
            isBillable: alloc.isBillable,
            billableRate: alloc.billableRate
          })),
          appliedRules
        };
      }
    }
    
    // Default allocation if no rules match
    return {
      allocations: [{
        departmentId: expense.departmentId,
        percentage: 100,
        isBillable: false
      }],
      appliedRules: ['DEFAULT_DEPARTMENT_ALLOCATION']
    };
  }

  private async evaluateRuleConditions(rule: AllocationRule, expense: Expense): Promise<boolean> {
    for (const condition of rule.conditions) {
      const fieldValue = this.getExpenseFieldValue(condition.field, expense);
      const matches = this.evaluateCondition(condition, fieldValue);
      
      if (!matches) {
        return false; // All conditions must match
      }
    }
    
    return true;
  }

  private getExpenseFieldValue(field: string, expense: Expense): any {
    switch (field) {
      case 'employeeId':
        return expense.employeeId;
      case 'departmentId':
        return expense.departmentId;
      case 'categoryId':
        return expense.categoryId;
      case 'merchantName':
        return expense.merchantName;
      case 'amount':
        return expense.totalAmount;
      case 'location':
        return expense.location;
      case 'customField':
        return expense.customFields;
      default:
        return null;
    }
  }

  private evaluateCondition(condition: any, fieldValue: any): boolean {
    switch (condition.operator) {
      case 'equals':
        return fieldValue === condition.value;
      case 'contains':
        return typeof fieldValue === 'string' && 
               fieldValue.toLowerCase().includes(condition.value.toLowerCase());
      case 'in':
        return Array.isArray(condition.value) && condition.value.includes(fieldValue);
      case 'greater_than':
        return typeof fieldValue === 'number' && fieldValue > condition.value;
      case 'less_than':
        return typeof fieldValue === 'number' && fieldValue < condition.value;
      case 'between':
        return typeof fieldValue === 'number' && 
               fieldValue >= condition.value[0] && 
               fieldValue <= condition.value[1];
      default:
        return false;
    }
  }

  private async getEntityDetails(
    projectId?: string,
    costCenterId?: string,
    departmentId?: string,
    organizationId?: string
  ): Promise<{
    projectName?: string;
    costCenterName?: string;
    departmentName?: string;
    isBillable?: boolean;
    billableRate?: number;
  }> {
    const details: any = {};
    
    if (projectId) {
      const project = await this.getProjectById(projectId, organizationId!);
      if (project) {
        details.projectName = project.name;
        details.isBillable = project.isBillable;
        details.billableRate = project.billableRate;
      }
    }
    
    if (costCenterId) {
      const costCenter = await this.getCostCenterById(costCenterId, organizationId!);
      if (costCenter) {
        details.costCenterName = costCenter.name;
      }
    }
    
    if (departmentId) {
      const department = await this.getDepartmentById(departmentId, organizationId!);
      if (department) {
        details.departmentName = department.name;
      }
    }
    
    return details;
  }

  private async checkBudgetLimits(
    entityId: string,
    amount: number,
    organizationId: string,
    expenseDate: Date
  ): Promise<{
    violations: any[];
    warnings: string[];
    impact: {
      remainingBudget?: number;
      utilizationPercentage?: number;
      isOverBudget: boolean;
      warningTriggered: boolean;
    };
  }> {
    const orgLimits = this.budgetLimits.get(organizationId) || [];
    const applicableLimits = orgLimits.filter(limit => 
      limit.entityId === entityId && 
      limit.isActive &&
      this.isDateInPeriod(expenseDate, limit.period)
    );

    const violations = [];
    const warnings = [];
    let remainingBudget = 0;
    let utilizationPercentage = 0;
    let isOverBudget = false;
    let warningTriggered = false;

    for (const limit of applicableLimits) {
      // Get current spending for this limit
      const currentSpending = await this.getCurrentSpending(limit, organizationId);
      const projectedSpending = currentSpending + amount;
      
      utilizationPercentage = (projectedSpending / limit.amount) * 100;
      remainingBudget = limit.amount - projectedSpending;
      
      if (projectedSpending > limit.amount) {
        isOverBudget = true;
        violations.push({
          entityType: limit.entityType,
          entityId: limit.entityId,
          entityName: await this.getEntityName(limit.entityType, limit.entityId, organizationId),
          limitType: limit.limitType,
          limitAmount: limit.amount,
          currentSpend: currentSpending,
          projectedSpend: projectedSpending,
          overageAmount: projectedSpending - limit.amount
        });
      } else if (utilizationPercentage >= limit.warningThreshold) {
        warningTriggered = true;
        warnings.push(
          `${limit.entityType} budget at ${utilizationPercentage.toFixed(1)}% utilization`
        );
      }
    }

    return {
      violations,
      warnings,
      impact: {
        remainingBudget,
        utilizationPercentage,
        isOverBudget,
        warningTriggered
      }
    };
  }

  private async updateBudgetTracking(
    allocations: any[],
    expenseDate: Date,
    organizationId: string
  ): Promise<void> {
    // In production, this would update budget tracking tables
    console.log('Updating budget tracking for allocations:', allocations.length);
  }

  private async sendBudgetNotifications(
    violations: any[],
    warnings: string[],
    organizationId: string
  ): Promise<void> {
    // In production, this would send email notifications
    if (violations.length > 0) {
      console.log('Sending budget violation notifications:', violations.length);
    }
    if (warnings.length > 0) {
      console.log('Sending budget warning notifications:', warnings.length);
    }
  }

  private async validateProjectData(project: Project): Promise<void> {
    if (!project.name || project.name.trim().length === 0) {
      throw new Error('Project name is required');
    }
    
    if (!project.code || project.code.trim().length === 0) {
      throw new Error('Project code is required');
    }
    
    if (project.endDate && project.endDate <= project.startDate) {
      throw new Error('Project end date must be after start date');
    }
    
    if (project.budget !== undefined && project.budget < 0) {
      throw new Error('Project budget cannot be negative');
    }
  }

  private async validateCostCenterData(costCenter: CostCenter): Promise<void> {
    if (!costCenter.name || costCenter.name.trim().length === 0) {
      throw new Error('Cost center name is required');
    }
    
    if (!costCenter.code || costCenter.code.trim().length === 0) {
      throw new Error('Cost center code is required');
    }
    
    if (costCenter.budget !== undefined && costCenter.budget < 0) {
      throw new Error('Cost center budget cannot be negative');
    }
  }

  private async validateAllocationRule(rule: AllocationRule): Promise<void> {
    if (!rule.name || rule.name.trim().length === 0) {
      throw new Error('Allocation rule name is required');
    }
    
    if (rule.conditions.length === 0) {
      throw new Error('Allocation rule must have at least one condition');
    }
    
    if (rule.allocations.length === 0) {
      throw new Error('Allocation rule must have at least one allocation');
    }
    
    const totalPercentage = rule.allocations.reduce((sum, alloc) => sum + alloc.percentage, 0);
    if (Math.abs(totalPercentage - 100) > 0.01) {
      throw new Error('Allocation rule percentages must sum to 100%');
    }
  }

  private async validateBudgetLimit(limit: BudgetLimit): Promise<void> {
    if (limit.amount <= 0) {
      throw new Error('Budget limit amount must be positive');
    }
    
    if (limit.warningThreshold < 0 || limit.warningThreshold > 100) {
      throw new Error('Warning threshold must be between 0 and 100');
    }
    
    if (limit.period && limit.period.endDate <= limit.period.startDate) {
      throw new Error('Budget limit end date must be after start date');
    }
  }

  private async getProjectById(projectId: string, organizationId: string): Promise<Project | null> {
    const orgProjects = this.projects.get(organizationId) || [];
    return orgProjects.find(p => p.id === projectId) || null;
  }

  private async getCostCenterById(costCenterId: string, organizationId: string): Promise<CostCenter | null> {
    const orgCostCenters = this.costCenters.get(organizationId) || [];
    return orgCostCenters.find(cc => cc.id === costCenterId) || null;
  }

  private async getDepartmentById(departmentId: string, organizationId: string): Promise<Department | null> {
    const orgDepartments = this.departments.get(organizationId) || [];
    return orgDepartments.find(d => d.id === departmentId) || null;
  }

  private async getEntityById(
    entityType: 'PROJECT' | 'COST_CENTER' | 'DEPARTMENT',
    entityId: string,
    organizationId: string
  ): Promise<any> {
    switch (entityType) {
      case 'PROJECT':
        return this.getProjectById(entityId, organizationId);
      case 'COST_CENTER':
        return this.getCostCenterById(entityId, organizationId);
      case 'DEPARTMENT':
        return this.getDepartmentById(entityId, organizationId);
      default:
        return null;
    }
  }

  private async getEntityName(
    entityType: string,
    entityId: string,
    organizationId: string
  ): Promise<string> {
    const entity = await this.getEntityById(entityType as any, entityId, organizationId);
    return entity?.name || 'Unknown';
  }

  private async getExpensesForEntity(
    entityType: 'PROJECT' | 'COST_CENTER' | 'DEPARTMENT',
    entityId: string,
    organizationId: string,
    startDate: Date,
    endDate: Date
  ): Promise<Expense[]> {
    const criteria: any = {
      organizationId,
      expenseDate: { $gte: startDate, $lte: endDate }
    };

    switch (entityType) {
      case 'PROJECT':
        criteria.projectId = entityId;
        break;
      case 'COST_CENTER':
        criteria.costCenterId = entityId;
        break;
      case 'DEPARTMENT':
        criteria.departmentId = entityId;
        break;
    }

    return this.em.find(Expense, criteria);
  }

  private groupExpensesByMonth(
    expenses: Expense[],
    startDate: Date,
    endDate: Date
  ): Array<{ month: string; amount: number }> {
    const monthlyData = new Map<string, number>();
    
    expenses.forEach(expense => {
      const monthKey = expense.expenseDate.toISOString().substring(0, 7); // YYYY-MM
      monthlyData.set(monthKey, (monthlyData.get(monthKey) || 0) + expense.totalAmount);
    });

    return Array.from(monthlyData.entries())
      .map(([month, amount]) => ({ month, amount }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }

  private async calculateProjectBreakdown(expenses: Expense[], organizationId: string): Promise<any[]> {
    const projectData = new Map<string, { totalAllocated: number; billableAmount: number; expenseCount: number }>();
    
    expenses.forEach(expense => {
      if (expense.projectId) {
        const existing = projectData.get(expense.projectId) || { totalAllocated: 0, billableAmount: 0, expenseCount: 0 };
        existing.totalAllocated += expense.totalAmount;
        existing.expenseCount += 1;
        if (expense.isBillable) {
          existing.billableAmount += expense.totalAmount;
        }
        projectData.set(expense.projectId, existing);
      }
    });

    const breakdown = [];
    for (const [projectId, data] of projectData.entries()) {
      const project = await this.getProjectById(projectId, organizationId);
      const utilizationPercentage = project?.budget ? (data.totalAllocated / project.budget) * 100 : 0;
      
      breakdown.push({
        projectId,
        projectName: project?.name || 'Unknown Project',
        totalAllocated: data.totalAllocated,
        billableAmount: data.billableAmount,
        expenseCount: data.expenseCount,
        utilizationPercentage
      });
    }

    return breakdown.sort((a, b) => b.totalAllocated - a.totalAllocated);
  }

  private async calculateCostCenterBreakdown(expenses: Expense[], organizationId: string): Promise<any[]> {
    const costCenterData = new Map<string, { totalAllocated: number; expenseCount: number }>();
    
    expenses.forEach(expense => {
      if (expense.costCenterId) {
        const existing = costCenterData.get(expense.costCenterId) || { totalAllocated: 0, expenseCount: 0 };
        existing.totalAllocated += expense.totalAmount;
        existing.expenseCount += 1;
        costCenterData.set(expense.costCenterId, existing);
      }
    });

    const breakdown = [];
    for (const [costCenterId, data] of costCenterData.entries()) {
      const costCenter = await this.getCostCenterById(costCenterId, organizationId);
      const utilizationPercentage = costCenter?.budget ? (data.totalAllocated / costCenter.budget) * 100 : 0;
      
      breakdown.push({
        costCenterId,
        costCenterName: costCenter?.name || 'Unknown Cost Center',
        totalAllocated: data.totalAllocated,
        expenseCount: data.expenseCount,
        utilizationPercentage
      });
    }

    return breakdown.sort((a, b) => b.totalAllocated - a.totalAllocated);
  }

  private async calculateDepartmentBreakdown(expenses: Expense[], organizationId: string): Promise<any[]> {
    const departmentData = new Map<string, { totalAllocated: number; expenseCount: number }>();
    
    expenses.forEach(expense => {
      if (expense.departmentId) {
        const existing = departmentData.get(expense.departmentId) || { totalAllocated: 0, expenseCount: 0 };
        existing.totalAllocated += expense.totalAmount;
        existing.expenseCount += 1;
        departmentData.set(expense.departmentId, existing);
      }
    });

    const breakdown = [];
    for (const [departmentId, data] of departmentData.entries()) {
      const department = await this.getDepartmentById(departmentId, organizationId);
      
      breakdown.push({
        departmentId,
        departmentName: department?.name || 'Unknown Department',
        totalAllocated: data.totalAllocated,
        expenseCount: data.expenseCount
      });
    }

    return breakdown.sort((a, b) => b.totalAllocated - a.totalAllocated);
  }

  private calculateAllocationTrends(
    expenses: Expense[],
    timeframe: 'month' | 'quarter' | 'year'
  ): Array<{ period: string; totalAllocated: number; billableAmount: number; projectCount: number }> {
    const trends = new Map<string, { totalAllocated: number; billableAmount: number; projects: Set<string> }>();
    
    expenses.forEach(expense => {
      let periodKey: string;
      const date = expense.expenseDate;
      
      switch (timeframe) {
        case 'month':
          periodKey = date.toISOString().substring(0, 7); // YYYY-MM
          break;
        case 'quarter':
          const quarter = Math.floor(date.getMonth() / 3) + 1;
          periodKey = `${date.getFullYear()}-Q${quarter}`;
          break;
        case 'year':
          periodKey = date.getFullYear().toString();
          break;
      }
      
      const existing = trends.get(periodKey) || { totalAllocated: 0, billableAmount: 0, projects: new Set() };
      existing.totalAllocated += expense.totalAmount;
      if (expense.isBillable) {
        existing.billableAmount += expense.totalAmount;
      }
      if (expense.projectId) {
        existing.projects.add(expense.projectId);
      }
      trends.set(periodKey, existing);
    });

    return Array.from(trends.entries())
      .map(([period, data]) => ({
        period,
        totalAllocated: data.totalAllocated,
        billableAmount: data.billableAmount,
        projectCount: data.projects.size
      }))
      .sort((a, b) => a.period.localeCompare(b.period));
  }

  private isDateInPeriod(date: Date, period?: { startDate: Date; endDate: Date }): boolean {
    if (!period) return true;
    return date >= period.startDate && date <= period.endDate;
  }

  private async getCurrentSpending(limit: BudgetLimit, organizationId: string): Promise<number> {
    // Mock implementation - in production, would query actual spending
    return Math.random() * limit.amount * 0.8; // Random spending up to 80% of limit
  }

  private initializeTestData(): void {
    // Initialize with some test data
    const testProjects: Project[] = [
      {
        id: 'proj-alpha',
        organizationId: 'org-123',
        name: 'Project Alpha',
        code: 'ALPHA',
        description: 'Strategic initiative for Q1',
        clientId: 'client-acme',
        managerId: 'manager-001',
        departmentId: 'dept-engineering',
        status: 'ACTIVE',
        startDate: new Date('2024-01-01'),
        endDate: new Date('2024-12-31'),
        budget: 100000,
        currency: 'USD',
        billableRate: 150,
        isBillable: true,
        costCenterIds: ['cc-001', 'cc-002'],
        tags: ['strategic', 'high-priority'],
        customFields: { priority: 'high', region: 'north-america' },
        createdBy: 'admin',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ];

    const testCostCenters: CostCenter[] = [
      {
        id: 'cc-001',
        organizationId: 'org-123',
        name: 'Engineering Operations',
        code: 'ENG-OPS',
        description: 'Engineering operational expenses',
        departmentId: 'dept-engineering',
        managerId: 'manager-001',
        type: 'DEPARTMENT',
        status: 'ACTIVE',
        budget: 50000,
        currency: 'USD',
        budgetPeriod: 'QUARTERLY',
        accountCode: '6000',
        glAccount: '6000-001',
        tags: ['engineering', 'operations'],
        customFields: {},
        createdBy: 'admin',
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ];

    this.projects.set('org-123', testProjects);
    this.costCenters.set('org-123', testCostCenters);
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
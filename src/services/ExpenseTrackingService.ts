import { EntityManager } from '@mikro-orm/core';
import { AuditLogService } from './AuditLogService';

export interface ExpenseCategory {
  id: string;
  name: string;
  description?: string;
  parentCategoryId?: string;
  organizationId: string;
  isActive: boolean;
  allowSubcategories: boolean;
  requiresReceipt: boolean;
  maxAmount?: number;
  glAccountCode?: string;
  taxDeductible: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Expense {
  id: string;
  organizationId: string;
  employeeId: string;
  categoryId: string;
  subcategoryId?: string;
  amount: number;
  currency: string;
  exchangeRate?: number;
  baseAmount: number; // Amount in organization's base currency
  description: string;
  businessPurpose: string;
  expenseDate: Date;
  submittedDate?: Date;
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'PAID' | 'REIMBURSED';
  approvalWorkflowId?: string;
  currentApprovalStep?: number;
  receiptIds: string[];
  attachmentIds: string[];
  merchantName?: string;
  merchantCategory?: string;
  location?: {
    address: string;
    city: string;
    state: string;
    country: string;
    coordinates?: {
      latitude: number;
      longitude: number;
    };
  };
  paymentMethod: 'CASH' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'BANK_TRANSFER' | 'OTHER';
  cardLast4?: string;
  isPersonal: boolean;
  isBillable: boolean;
  clientId?: string;
  projectId?: string;
  tags: string[];
  customFields: Record<string, any>;
  policyViolations: PolicyViolation[];
  approvalHistory: ApprovalStep[];
  reimbursementId?: string;
  journalEntryId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PolicyViolation {
  id: string;
  policyId: string;
  policyName: string;
  violationType: 'AMOUNT_EXCEEDED' | 'MISSING_RECEIPT' | 'INVALID_CATEGORY' | 'DUPLICATE_EXPENSE' | 'POLICY_RULE_VIOLATION';
  description: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  autoResolvable: boolean;
  resolvedAt?: Date;
  resolvedBy?: string;
}

export interface ApprovalStep {
  id: string;
  stepNumber: number;
  approverId: string;
  approverName: string;
  approverEmail: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'DELEGATED';
  comments?: string;
  processedAt?: Date;
  delegatedTo?: string;
}

export interface ExpenseFilters {
  organizationId: string;
  employeeId?: string;
  categoryId?: string;
  status?: string[];
  startDate?: Date;
  endDate?: Date;
  minAmount?: number;
  maxAmount?: number;
  currency?: string;
  isBillable?: boolean;
  hasViolations?: boolean;
  clientId?: string;
  projectId?: string;
  tags?: string[];
  searchTerm?: string;
}

export interface ExpenseSummary {
  totalExpenses: number;
  totalAmount: number;
  averageAmount: number;
  expensesByStatus: Record<string, number>;
  expensesByCategory: Array<{
    categoryId: string;
    categoryName: string;
    count: number;
    totalAmount: number;
  }>;
  monthlyTrend: Array<{
    month: string;
    count: number;
    totalAmount: number;
  }>;
  topMerchants: Array<{
    merchantName: string;
    count: number;
    totalAmount: number;
  }>;
  policyViolationsSummary: {
    totalViolations: number;
    violationsByType: Record<string, number>;
    violationsBySeverity: Record<string, number>;
  };
}

export class ExpenseTrackingService {
  private auditLogService: AuditLogService;

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
  }

  /**
   * Expense Category Management
   */

  async createCategory(
    categoryData: Omit<ExpenseCategory, 'id' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<ExpenseCategory> {
    // Validate parent category if specified
    if (categoryData.parentCategoryId) {
      const parentCategory = await this.em.findOne('ExpenseCategory', {
        id: categoryData.parentCategoryId,
        organizationId: categoryData.organizationId
      });

      if (!parentCategory) {
        throw new Error('Parent category not found');
      }

      if (!parentCategory.allowSubcategories) {
        throw new Error('Parent category does not allow subcategories');
      }
    }

    // Check for duplicate category name
    const existingCategory = await this.em.findOne('ExpenseCategory', {
      name: categoryData.name,
      organizationId: categoryData.organizationId,
      parentCategoryId: categoryData.parentCategoryId || null
    });

    if (existingCategory) {
      throw new Error('Category with this name already exists');
    }

    const category = this.em.create('ExpenseCategory', {
      ...categoryData,
      id: this.generateId(),
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await this.em.persistAndFlush(category);

    await this.auditLogService.logAction({
      organizationId: categoryData.organizationId,
      userId: createdBy,
      userEmail: '', // Would be populated from user context
      action: 'EXPENSE_CATEGORY_CREATED',
      resource: 'EXPENSE_CATEGORY',
      resourceId: category.id,
      details: {
        categoryName: category.name,
        parentCategoryId: category.parentCategoryId,
        requiresReceipt: category.requiresReceipt,
        maxAmount: category.maxAmount
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return category;
  }

  async updateCategory(
    categoryId: string,
    organizationId: string,
    updates: Partial<ExpenseCategory>,
    updatedBy: string
  ): Promise<ExpenseCategory> {
    const category = await this.em.findOne('ExpenseCategory', {
      id: categoryId,
      organizationId
    });

    if (!category) {
      throw new Error('Category not found');
    }

    // Validate name uniqueness if name is being updated
    if (updates.name && updates.name !== category.name) {
      const existingCategory = await this.em.findOne('ExpenseCategory', {
        name: updates.name,
        organizationId,
        parentCategoryId: category.parentCategoryId,
        id: { $ne: categoryId }
      });

      if (existingCategory) {
        throw new Error('Category with this name already exists');
      }
    }

    Object.assign(category, updates, { updatedAt: new Date() });
    await this.em.persistAndFlush(category);

    await this.auditLogService.logAction({
      organizationId,
      userId: updatedBy,
      userEmail: '',
      action: 'EXPENSE_CATEGORY_UPDATED',
      resource: 'EXPENSE_CATEGORY',
      resourceId: categoryId,
      details: {
        updates,
        categoryName: category.name
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return category;
  }

  async getCategories(
    organizationId: string,
    includeInactive: boolean = false
  ): Promise<ExpenseCategory[]> {
    const whereClause: any = { organizationId };
    
    if (!includeInactive) {
      whereClause.isActive = true;
    }

    return await this.em.find('ExpenseCategory', whereClause, {
      orderBy: { name: 'ASC' }
    });
  }

  async getCategoryHierarchy(organizationId: string): Promise<any[]> {
    const categories = await this.getCategories(organizationId);
    
    // Build hierarchy
    const categoryMap = new Map();
    const rootCategories = [];

    // First pass: create map and identify root categories
    categories.forEach(category => {
      categoryMap.set(category.id, { ...category, children: [] });
      if (!category.parentCategoryId) {
        rootCategories.push(category.id);
      }
    });

    // Second pass: build parent-child relationships
    categories.forEach(category => {
      if (category.parentCategoryId) {
        const parent = categoryMap.get(category.parentCategoryId);
        if (parent) {
          parent.children.push(categoryMap.get(category.id));
        }
      }
    });

    return rootCategories.map(id => categoryMap.get(id));
  }

  /**
   * Expense Management
   */

  async createExpense(
    expenseData: Omit<Expense, 'id' | 'status' | 'baseAmount' | 'policyViolations' | 'approvalHistory' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<Expense> {
    // Validate category exists
    const category = await this.em.findOne('ExpenseCategory', {
      id: expenseData.categoryId,
      organizationId: expenseData.organizationId,
      isActive: true
    });

    if (!category) {
      throw new Error('Invalid or inactive expense category');
    }

    // Calculate base amount (convert to organization's base currency)
    const baseAmount = await this.calculateBaseAmount(
      expenseData.amount,
      expenseData.currency,
      expenseData.organizationId,
      expenseData.exchangeRate
    );

    const expense = this.em.create('Expense', {
      ...expenseData,
      id: this.generateId(),
      status: 'DRAFT',
      baseAmount,
      policyViolations: [],
      approvalHistory: [],
      createdAt: new Date(),
      updatedAt: new Date()
    });

    // Check for policy violations
    const violations = await this.checkPolicyViolations(expense);
    expense.policyViolations = violations;

    await this.em.persistAndFlush(expense);

    await this.auditLogService.logAction({
      organizationId: expenseData.organizationId,
      userId: createdBy,
      userEmail: '',
      action: 'EXPENSE_CREATED',
      resource: 'EXPENSE',
      resourceId: expense.id,
      details: {
        amount: expense.amount,
        currency: expense.currency,
        categoryId: expense.categoryId,
        description: expense.description,
        hasViolations: violations.length > 0
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return expense;
  }

  async updateExpense(
    expenseId: string,
    organizationId: string,
    updates: Partial<Expense>,
    updatedBy: string
  ): Promise<Expense> {
    const expense = await this.em.findOne('Expense', {
      id: expenseId,
      organizationId
    });

    if (!expense) {
      throw new Error('Expense not found');
    }

    // Check if expense can be updated based on status
    if (!this.canUpdateExpense(expense.status)) {
      throw new Error(`Cannot update expense in ${expense.status} status`);
    }

    // Recalculate base amount if amount or currency changed
    if (updates.amount !== undefined || updates.currency !== undefined) {
      updates.baseAmount = await this.calculateBaseAmount(
        updates.amount || expense.amount,
        updates.currency || expense.currency,
        organizationId,
        updates.exchangeRate
      );
    }

    Object.assign(expense, updates, { updatedAt: new Date() });

    // Re-check policy violations if relevant fields changed
    if (this.shouldRecheckPolicies(updates)) {
      expense.policyViolations = await this.checkPolicyViolations(expense);
    }

    await this.em.persistAndFlush(expense);

    await this.auditLogService.logAction({
      organizationId,
      userId: updatedBy,
      userEmail: '',
      action: 'EXPENSE_UPDATED',
      resource: 'EXPENSE',
      resourceId: expenseId,
      details: {
        updates,
        previousStatus: expense.status
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return expense;
  }

  async getExpense(expenseId: string, organizationId: string): Promise<Expense | null> {
    return await this.em.findOne('Expense', {
      id: expenseId,
      organizationId
    }, {
      populate: ['category', 'employee', 'receipts', 'attachments']
    });
  }

  async getExpenses(
    filters: ExpenseFilters,
    pagination: { page: number; limit: number } = { page: 1, limit: 20 }
  ): Promise<{
    expenses: Expense[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const whereClause: any = { organizationId: filters.organizationId };

    if (filters.employeeId) {
      whereClause.employeeId = filters.employeeId;
    }

    if (filters.categoryId) {
      whereClause.categoryId = filters.categoryId;
    }

    if (filters.status && filters.status.length > 0) {
      whereClause.status = { $in: filters.status };
    }

    if (filters.startDate || filters.endDate) {
      whereClause.expenseDate = {};
      if (filters.startDate) {
        whereClause.expenseDate.$gte = filters.startDate;
      }
      if (filters.endDate) {
        whereClause.expenseDate.$lte = filters.endDate;
      }
    }

    if (filters.minAmount !== undefined) {
      whereClause.baseAmount = { $gte: filters.minAmount };
    }

    if (filters.maxAmount !== undefined) {
      if (whereClause.baseAmount) {
        whereClause.baseAmount.$lte = filters.maxAmount;
      } else {
        whereClause.baseAmount = { $lte: filters.maxAmount };
      }
    }

    if (filters.currency) {
      whereClause.currency = filters.currency;
    }

    if (filters.isBillable !== undefined) {
      whereClause.isBillable = filters.isBillable;
    }

    if (filters.hasViolations !== undefined) {
      if (filters.hasViolations) {
        whereClause.policyViolations = { $ne: [] };
      } else {
        whereClause.policyViolations = [];
      }
    }

    if (filters.clientId) {
      whereClause.clientId = filters.clientId;
    }

    if (filters.projectId) {
      whereClause.projectId = filters.projectId;
    }

    if (filters.tags && filters.tags.length > 0) {
      whereClause.tags = { $in: filters.tags };
    }

    if (filters.searchTerm) {
      whereClause.$or = [
        { description: { $ilike: `%${filters.searchTerm}%` } },
        { businessPurpose: { $ilike: `%${filters.searchTerm}%` } },
        { merchantName: { $ilike: `%${filters.searchTerm}%` } }
      ];
    }

    const [expenses, total] = await this.em.findAndCount('Expense', whereClause, {
      orderBy: { expenseDate: 'DESC' },
      limit: pagination.limit,
      offset: (pagination.page - 1) * pagination.limit,
      populate: ['category', 'employee']
    });

    return {
      expenses,
      total,
      page: pagination.page,
      limit: pagination.limit,
      totalPages: Math.ceil(total / pagination.limit)
    };
  }

  async deleteExpense(
    expenseId: string,
    organizationId: string,
    deletedBy: string
  ): Promise<void> {
    const expense = await this.em.findOne('Expense', {
      id: expenseId,
      organizationId
    });

    if (!expense) {
      throw new Error('Expense not found');
    }

    if (!this.canDeleteExpense(expense.status)) {
      throw new Error(`Cannot delete expense in ${expense.status} status`);
    }

    await this.em.removeAndFlush(expense);

    await this.auditLogService.logAction({
      organizationId,
      userId: deletedBy,
      userEmail: '',
      action: 'EXPENSE_DELETED',
      resource: 'EXPENSE',
      resourceId: expenseId,
      details: {
        amount: expense.amount,
        currency: expense.currency,
        description: expense.description,
        status: expense.status
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'HIGH',
      category: 'DATA_MODIFICATION',
      success: true
    });
  }

  async submitExpense(
    expenseId: string,
    organizationId: string,
    submittedBy: string
  ): Promise<Expense> {
    const expense = await this.em.findOne('Expense', {
      id: expenseId,
      organizationId
    });

    if (!expense) {
      throw new Error('Expense not found');
    }

    if (expense.status !== 'DRAFT') {
      throw new Error('Only draft expenses can be submitted');
    }

    // Validate required fields
    await this.validateExpenseForSubmission(expense);

    expense.status = 'SUBMITTED';
    expense.submittedDate = new Date();
    expense.updatedAt = new Date();

    await this.em.persistAndFlush(expense);

    // Trigger approval workflow if configured
    await this.initiateApprovalWorkflow(expense);

    await this.auditLogService.logAction({
      organizationId,
      userId: submittedBy,
      userEmail: '',
      action: 'EXPENSE_SUBMITTED',
      resource: 'EXPENSE',
      resourceId: expenseId,
      details: {
        amount: expense.amount,
        currency: expense.currency,
        hasViolations: expense.policyViolations.length > 0
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return expense;
  }

  /**
   * Expense Analytics and Reporting
   */

  async getExpenseSummary(
    organizationId: string,
    filters: Partial<ExpenseFilters> = {},
    period: 'month' | 'quarter' | 'year' = 'month'
  ): Promise<ExpenseSummary> {
    const baseFilters = { ...filters, organizationId };
    
    // Get all expenses for the period
    const { expenses } = await this.getExpenses(baseFilters, { page: 1, limit: 10000 });

    const totalExpenses = expenses.length;
    const totalAmount = expenses.reduce((sum, exp) => sum + exp.baseAmount, 0);
    const averageAmount = totalExpenses > 0 ? totalAmount / totalExpenses : 0;

    // Group by status
    const expensesByStatus: Record<string, number> = {};
    expenses.forEach(expense => {
      expensesByStatus[expense.status] = (expensesByStatus[expense.status] || 0) + 1;
    });

    // Group by category
    const categoryMap = new Map<string, { name: string; count: number; totalAmount: number }>();
    expenses.forEach(expense => {
      const key = expense.categoryId;
      if (!categoryMap.has(key)) {
        categoryMap.set(key, {
          name: expense.category?.name || 'Unknown',
          count: 0,
          totalAmount: 0
        });
      }
      const categoryData = categoryMap.get(key)!;
      categoryData.count++;
      categoryData.totalAmount += expense.baseAmount;
    });

    const expensesByCategory = Array.from(categoryMap.entries()).map(([categoryId, data]) => ({
      categoryId,
      categoryName: data.name,
      count: data.count,
      totalAmount: data.totalAmount
    })).sort((a, b) => b.totalAmount - a.totalAmount);

    // Monthly trend
    const monthlyMap = new Map<string, { count: number; totalAmount: number }>();
    expenses.forEach(expense => {
      const monthKey = expense.expenseDate.toISOString().substring(0, 7); // YYYY-MM
      if (!monthlyMap.has(monthKey)) {
        monthlyMap.set(monthKey, { count: 0, totalAmount: 0 });
      }
      const monthData = monthlyMap.get(monthKey)!;
      monthData.count++;
      monthData.totalAmount += expense.baseAmount;
    });

    const monthlyTrend = Array.from(monthlyMap.entries())
      .map(([month, data]) => ({ month, ...data }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Top merchants
    const merchantMap = new Map<string, { count: number; totalAmount: number }>();
    expenses.forEach(expense => {
      if (expense.merchantName) {
        const key = expense.merchantName;
        if (!merchantMap.has(key)) {
          merchantMap.set(key, { count: 0, totalAmount: 0 });
        }
        const merchantData = merchantMap.get(key)!;
        merchantData.count++;
        merchantData.totalAmount += expense.baseAmount;
      }
    });

    const topMerchants = Array.from(merchantMap.entries())
      .map(([merchantName, data]) => ({ merchantName, ...data }))
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 10);

    // Policy violations summary
    const allViolations = expenses.flatMap(exp => exp.policyViolations);
    const violationsByType: Record<string, number> = {};
    const violationsBySeverity: Record<string, number> = {};

    allViolations.forEach(violation => {
      violationsByType[violation.violationType] = (violationsByType[violation.violationType] || 0) + 1;
      violationsBySeverity[violation.severity] = (violationsBySeverity[violation.severity] || 0) + 1;
    });

    return {
      totalExpenses,
      totalAmount,
      averageAmount,
      expensesByStatus,
      expensesByCategory,
      monthlyTrend,
      topMerchants,
      policyViolationsSummary: {
        totalViolations: allViolations.length,
        violationsByType,
        violationsBySeverity
      }
    };
  }

  /**
   * Private helper methods
   */

  private async calculateBaseAmount(
    amount: number,
    currency: string,
    organizationId: string,
    exchangeRate?: number
  ): Promise<number> {
    // Get organization's base currency
    const organization = await this.em.findOne('Organization', { id: organizationId });
    const baseCurrency = organization?.baseCurrency || 'USD';

    if (currency === baseCurrency) {
      return amount;
    }

    if (exchangeRate) {
      return amount * exchangeRate;
    }

    // In a real implementation, this would fetch current exchange rates
    // For now, return the original amount
    return amount;
  }

  private async checkPolicyViolations(expense: Expense): Promise<PolicyViolation[]> {
    const violations: PolicyViolation[] = [];

    // Get category to check requirements
    const category = await this.em.findOne('ExpenseCategory', { id: expense.categoryId });
    
    if (category) {
      // Check if receipt is required but missing
      if (category.requiresReceipt && expense.receiptIds.length === 0) {
        violations.push({
          id: this.generateId(),
          policyId: 'receipt_required',
          policyName: 'Receipt Required',
          violationType: 'MISSING_RECEIPT',
          description: `Receipt is required for ${category.name} expenses`,
          severity: 'HIGH',
          autoResolvable: false
        });
      }

      // Check if amount exceeds category limit
      if (category.maxAmount && expense.baseAmount > category.maxAmount) {
        violations.push({
          id: this.generateId(),
          policyId: 'amount_limit',
          policyName: 'Category Amount Limit',
          violationType: 'AMOUNT_EXCEEDED',
          description: `Amount ${expense.baseAmount} exceeds category limit of ${category.maxAmount}`,
          severity: 'MEDIUM',
          autoResolvable: false
        });
      }
    }

    // Check for duplicate expenses (same amount, date, merchant within 24 hours)
    const duplicateExpense = await this.em.findOne('Expense', {
      organizationId: expense.organizationId,
      employeeId: expense.employeeId,
      amount: expense.amount,
      merchantName: expense.merchantName,
      expenseDate: {
        $gte: new Date(expense.expenseDate.getTime() - 24 * 60 * 60 * 1000),
        $lte: new Date(expense.expenseDate.getTime() + 24 * 60 * 60 * 1000)
      },
      id: { $ne: expense.id }
    });

    if (duplicateExpense) {
      violations.push({
        id: this.generateId(),
        policyId: 'duplicate_expense',
        policyName: 'Duplicate Expense Detection',
        violationType: 'DUPLICATE_EXPENSE',
        description: `Potential duplicate expense found: similar amount and merchant on ${expense.expenseDate.toDateString()}`,
        severity: 'MEDIUM',
        autoResolvable: false
      });
    }

    return violations;
  }

  private canUpdateExpense(status: string): boolean {
    return ['DRAFT', 'REJECTED'].includes(status);
  }

  private canDeleteExpense(status: string): boolean {
    return ['DRAFT'].includes(status);
  }

  private shouldRecheckPolicies(updates: Partial<Expense>): boolean {
    const fieldsToCheck = ['amount', 'categoryId', 'receiptIds', 'merchantName', 'expenseDate'];
    return fieldsToCheck.some(field => updates[field] !== undefined);
  }

  private async validateExpenseForSubmission(expense: Expense): Promise<void> {
    const errors: string[] = [];

    if (!expense.description || expense.description.trim().length === 0) {
      errors.push('Description is required');
    }

    if (!expense.businessPurpose || expense.businessPurpose.trim().length === 0) {
      errors.push('Business purpose is required');
    }

    if (expense.amount <= 0) {
      errors.push('Amount must be greater than zero');
    }

    if (!expense.categoryId) {
      errors.push('Category is required');
    }

    if (!expense.expenseDate) {
      errors.push('Expense date is required');
    }

    // Check if expense date is not in the future
    if (expense.expenseDate > new Date()) {
      errors.push('Expense date cannot be in the future');
    }

    // Check if expense date is not too old (e.g., more than 1 year)
    const oneYearAgo = new Date();
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
    if (expense.expenseDate < oneYearAgo) {
      errors.push('Expense date cannot be more than one year old');
    }

    if (errors.length > 0) {
      throw new Error(`Validation failed: ${errors.join(', ')}`);
    }
  }

  private async initiateApprovalWorkflow(expense: Expense): Promise<void> {
    // Get approval workflow configuration for the organization
    const workflowConfig = await this.em.findOne('ApprovalWorkflowConfig', {
      organizationId: expense.organizationId,
      isActive: true
    });

    if (!workflowConfig) {
      // No approval workflow configured, auto-approve
      expense.status = 'APPROVED';
      await this.em.persistAndFlush(expense);
      return;
    }

    // Create approval workflow instance
    const workflowInstance = this.em.create('ApprovalWorkflowInstance', {
      id: this.generateId(),
      workflowConfigId: workflowConfig.id,
      expenseId: expense.id,
      organizationId: expense.organizationId,
      currentStep: 1,
      status: 'PENDING',
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await this.em.persistAndFlush(workflowInstance);

    expense.approvalWorkflowId = workflowInstance.id;
    expense.currentApprovalStep = 1;
    await this.em.persistAndFlush(expense);

    // Trigger first approval step
    await this.processApprovalStep(workflowInstance);
  }

  private async processApprovalStep(workflowInstance: any): Promise<void> {
    // Get the current approval step configuration
    const stepConfig = await this.em.findOne('ApprovalStepConfig', {
      workflowConfigId: workflowInstance.workflowConfigId,
      stepNumber: workflowInstance.currentStep
    });

    if (!stepConfig) {
      // No more steps, approve the expense
      const expense = await this.em.findOne('Expense', { id: workflowInstance.expenseId });
      if (expense) {
        expense.status = 'APPROVED';
        await this.em.persistAndFlush(expense);
      }
      return;
    }

    // Create approval step instance
    const approvalStep = this.em.create('ApprovalStep', {
      id: this.generateId(),
      workflowInstanceId: workflowInstance.id,
      stepNumber: workflowInstance.currentStep,
      approverId: stepConfig.approverId,
      approverName: stepConfig.approverName,
      approverEmail: stepConfig.approverEmail,
      status: 'PENDING',
      createdAt: new Date()
    });

    await this.em.persistAndFlush(approvalStep);

    // Send notification to approver (would integrate with notification service)
    // await this.notificationService.sendApprovalRequest(approvalStep);
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
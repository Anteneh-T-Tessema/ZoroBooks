import { EntityManager } from '@mikro-orm/core';
import { Expense } from '../models/Expense';
import { Receipt } from '../models/Receipt';
import { ExpenseCategory } from '../models/ExpenseCategory';
import { AuditLogService } from './AuditLogService';
import { IntelligentDuplicateDetectionService } from './IntelligentDuplicateDetectionService';
import { AICategorizationEngine } from './AICategorizationEngine';

export interface CreateExpenseRequest {
  organizationId: string;
  employeeId: string;
  categoryId?: string;
  merchantName: string;
  description?: string;
  baseAmount: number;
  currency: string;
  expenseDate: Date;
  paymentMethod: 'CASH' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'CHECK' | 'BANK_TRANSFER' | 'DIGITAL_WALLET' | 'OTHER';
  location?: string;
  projectId?: string;
  departmentId?: string;
  costCenterId?: string;
  isBillable?: boolean;
  clientId?: string;
  taxAmount?: number;
  tipAmount?: number;
  notes?: string;
  receiptIds?: string[];
  tags?: string[];
  customFields?: Record<string, any>;
}

export interface UpdateExpenseRequest {
  categoryId?: string;
  merchantName?: string;
  description?: string;
  baseAmount?: number;
  currency?: string;
  expenseDate?: Date;
  paymentMethod?: 'CASH' | 'CREDIT_CARD' | 'DEBIT_CARD' | 'CHECK' | 'BANK_TRANSFER' | 'DIGITAL_WALLET' | 'OTHER';
  location?: string;
  projectId?: string;
  departmentId?: string;
  costCenterId?: string;
  isBillable?: boolean;
  clientId?: string;
  taxAmount?: number;
  tipAmount?: number;
  notes?: string;
  tags?: string[];
  customFields?: Record<string, any>;
}

export interface ExpenseSearchCriteria {
  organizationId: string;
  employeeId?: string;
  categoryId?: string;
  status?: ExpenseStatus[];
  merchantName?: string;
  minAmount?: number;
  maxAmount?: number;
  startDate?: Date;
  endDate?: Date;
  paymentMethod?: string[];
  projectId?: string;
  departmentId?: string;
  costCenterId?: string;
  isBillable?: boolean;
  clientId?: string;
  tags?: string[];
  hasReceipts?: boolean;
  isReimbursable?: boolean;
  approvalStatus?: ApprovalStatus[];
  createdBy?: string;
  lastModifiedBy?: string;
  customFields?: Record<string, any>;
  sortBy?: 'expenseDate' | 'createdAt' | 'baseAmount' | 'merchantName' | 'status';
  sortOrder?: 'ASC' | 'DESC';
  limit?: number;
  offset?: number;
}

export interface BulkExpenseOperation {
  expenseIds: string[];
  operation: 'UPDATE' | 'DELETE' | 'APPROVE' | 'REJECT' | 'SUBMIT' | 'RECALL';
  updateData?: Partial<UpdateExpenseRequest>;
  reason?: string;
  notes?: string;
}

export interface ExpenseValidationResult {
  isValid: boolean;
  errors: Array<{
    field: string;
    code: string;
    message: string;
    severity: 'ERROR' | 'WARNING' | 'INFO';
  }>;
  warnings: Array<{
    field: string;
    code: string;
    message: string;
    suggestion?: string;
  }>;
}

export interface ExpenseStatusTransition {
  fromStatus: ExpenseStatus;
  toStatus: ExpenseStatus;
  allowedRoles: string[];
  requiredConditions: Array<{
    condition: string;
    description: string;
  }>;
  automaticActions: Array<{
    action: string;
    description: string;
  }>;
}

export enum ExpenseStatus {
  DRAFT = 'DRAFT',
  SUBMITTED = 'SUBMITTED',
  UNDER_REVIEW = 'UNDER_REVIEW',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  PAID = 'PAID',
  CANCELLED = 'CANCELLED',
  FLAGGED = 'FLAGGED'
}

export enum ApprovalStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  ESCALATED = 'ESCALATED'
}

export class ExpenseService {
  private auditLogService: AuditLogService;
  private duplicateDetectionService: IntelligentDuplicateDetectionService;
  private aiCategorizationEngine: AICategorizationEngine;

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.duplicateDetectionService = new IntelligentDuplicateDetectionService(em);
    this.aiCategorizationEngine = new AICategorizationEngine(em);
  }

  async createExpense(
    request: CreateExpenseRequest,
    createdBy: string
  ): Promise<{ expense: Expense; validationResult: ExpenseValidationResult; duplicateCheck?: any; aiSuggestion?: any }> {
    try {
      // Step 1: Validate the expense data
      const validationResult = await this.validateExpenseData(request);
      
      if (!validationResult.isValid) {
        const hasErrors = validationResult.errors.some(e => e.severity === 'ERROR');
        if (hasErrors) {
          throw new Error(`Validation failed: ${validationResult.errors.map(e => e.message).join(', ')}`);
        }
      }

      // Step 2: Create the expense entity
      const expense = new Expense();
      expense.id = this.generateId();
      expense.organizationId = request.organizationId;
      expense.employeeId = request.employeeId;
      expense.categoryId = request.categoryId;
      expense.merchantName = request.merchantName;
      expense.description = request.description;
      expense.baseAmount = request.baseAmount;
      expense.currency = request.currency;
      expense.expenseDate = request.expenseDate;
      expense.paymentMethod = request.paymentMethod;
      expense.location = request.location;
      expense.projectId = request.projectId;
      expense.departmentId = request.departmentId;
      expense.costCenterId = request.costCenterId;
      expense.isBillable = request.isBillable || false;
      expense.clientId = request.clientId;
      expense.taxAmount = request.taxAmount || 0;
      expense.tipAmount = request.tipAmount || 0;
      expense.totalAmount = expense.baseAmount + expense.taxAmount + expense.tipAmount;
      expense.notes = request.notes;
      expense.tags = request.tags || [];
      expense.customFields = request.customFields || {};
      expense.status = ExpenseStatus.DRAFT;
      expense.approvalStatus = ApprovalStatus.PENDING;
      expense.isReimbursable = true; // Default to reimbursable
      expense.createdBy = createdBy;
      expense.lastModifiedBy = createdBy;
      expense.createdAt = new Date();
      expense.updatedAt = new Date();

      // Step 3: AI-powered categorization if no category provided
      let aiSuggestion = null;
      if (!request.categoryId) {
        try {
          const categorizationRequest = {
            organizationId: request.organizationId,
            expenseId: expense.id,
            merchantName: request.merchantName,
            description: request.description || '',
            amount: request.baseAmount,
            currency: request.currency,
            expenseDate: request.expenseDate,
            paymentMethod: request.paymentMethod,
            location: request.location
          };

          const context = await this.buildCategorizationContext(request.organizationId, request.employeeId);
          aiSuggestion = await this.aiCategorizationEngine.categorizeExpenseIntelligently(
            categorizationRequest,
            context
          );

          // Auto-assign category if confidence is high enough
          if (aiSuggestion.confidence >= 90) {
            expense.categoryId = aiSuggestion.categoryId;
            expense.aiCategorized = true;
            expense.aiConfidence = aiSuggestion.confidence;
          }
        } catch (error) {
          console.warn('AI categorization failed:', error.message);
        }
      }

      // Step 4: Associate receipts if provided
      if (request.receiptIds && request.receiptIds.length > 0) {
        const receipts = await this.em.find(Receipt, {
          id: { $in: request.receiptIds },
          organizationId: request.organizationId
        });

        if (receipts.length !== request.receiptIds.length) {
          throw new Error('One or more receipts not found or do not belong to organization');
        }

        // Update receipts to link to this expense
        receipts.forEach(receipt => {
          receipt.expenseId = expense.id;
          receipt.updatedAt = new Date();
        });

        await this.em.persistAndFlush(receipts);
      }

      // Step 5: Duplicate detection
      let duplicateCheck = null;
      try {
        const receipts = request.receiptIds ? 
          await this.em.find(Receipt, { id: { $in: request.receiptIds } }) : [];
        
        duplicateCheck = await this.duplicateDetectionService.detectDuplicates(expense, receipts);
        
        if (duplicateCheck.isDuplicate && duplicateCheck.overallConfidence >= 95) {
          expense.status = ExpenseStatus.FLAGGED;
          expense.flagReason = 'POTENTIAL_DUPLICATE';
          expense.flagDetails = {
            duplicateConfidence: duplicateCheck.overallConfidence,
            candidateCount: duplicateCheck.candidates.length
          };
        }
      } catch (error) {
        console.warn('Duplicate detection failed:', error.message);
      }

      // Step 6: Save the expense
      await this.em.persistAndFlush(expense);

      // Step 7: Log the creation
      await this.auditLogService.logAction({
        organizationId: request.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'EXPENSE_CREATED',
        resource: 'EXPENSE',
        resourceId: expense.id,
        details: {
          merchantName: expense.merchantName,
          amount: expense.baseAmount,
          currency: expense.currency,
          category: expense.categoryId,
          status: expense.status,
          aiCategorized: expense.aiCategorized,
          duplicateRisk: duplicateCheck?.isDuplicate || false
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'EXPENSE_MANAGEMENT',
        success: true
      });

      return {
        expense,
        validationResult,
        duplicateCheck,
        aiSuggestion
      };

    } catch (error) {
      // Log the failure
      await this.auditLogService.logAction({
        organizationId: request.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'EXPENSE_CREATE_FAILED',
        resource: 'EXPENSE',
        resourceId: 'unknown',
        details: {
          error: error.message,
          merchantName: request.merchantName,
          amount: request.baseAmount
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async updateExpense(
    expenseId: string,
    request: UpdateExpenseRequest,
    updatedBy: string,
    organizationId: string
  ): Promise<{ expense: Expense; validationResult: ExpenseValidationResult }> {
    try {
      // Find the expense
      const expense = await this.em.findOne(Expense, {
        id: expenseId,
        organizationId
      });

      if (!expense) {
        throw new Error('Expense not found');
      }

      // Check if expense can be updated
      if (!this.canUpdateExpense(expense, updatedBy)) {
        throw new Error('Expense cannot be updated in current status or by current user');
      }

      // Store original values for audit
      const originalValues = { ...expense };

      // Step 1: Validate the update data
      const validationResult = await this.validateExpenseData({
        ...expense,
        ...request
      } as CreateExpenseRequest);

      if (!validationResult.isValid) {
        const hasErrors = validationResult.errors.some(e => e.severity === 'ERROR');
        if (hasErrors) {
          throw new Error(`Validation failed: ${validationResult.errors.map(e => e.message).join(', ')}`);
        }
      }

      // Step 2: Apply updates
      const updatedFields = [];
      
      if (request.categoryId !== undefined && request.categoryId !== expense.categoryId) {
        expense.categoryId = request.categoryId;
        expense.aiCategorized = false; // Reset AI flag when manually changed
        updatedFields.push('categoryId');
      }
      
      if (request.merchantName !== undefined && request.merchantName !== expense.merchantName) {
        expense.merchantName = request.merchantName;
        updatedFields.push('merchantName');
      }
      
      if (request.description !== undefined && request.description !== expense.description) {
        expense.description = request.description;
        updatedFields.push('description');
      }
      
      if (request.baseAmount !== undefined && request.baseAmount !== expense.baseAmount) {
        expense.baseAmount = request.baseAmount;
        expense.totalAmount = expense.baseAmount + expense.taxAmount + expense.tipAmount;
        updatedFields.push('baseAmount');
      }
      
      if (request.currency !== undefined && request.currency !== expense.currency) {
        expense.currency = request.currency;
        updatedFields.push('currency');
      }
      
      if (request.expenseDate !== undefined && request.expenseDate.getTime() !== expense.expenseDate.getTime()) {
        expense.expenseDate = request.expenseDate;
        updatedFields.push('expenseDate');
      }
      
      if (request.paymentMethod !== undefined && request.paymentMethod !== expense.paymentMethod) {
        expense.paymentMethod = request.paymentMethod;
        updatedFields.push('paymentMethod');
      }
      
      if (request.location !== undefined && request.location !== expense.location) {
        expense.location = request.location;
        updatedFields.push('location');
      }
      
      if (request.projectId !== undefined && request.projectId !== expense.projectId) {
        expense.projectId = request.projectId;
        updatedFields.push('projectId');
      }
      
      if (request.departmentId !== undefined && request.departmentId !== expense.departmentId) {
        expense.departmentId = request.departmentId;
        updatedFields.push('departmentId');
      }
      
      if (request.costCenterId !== undefined && request.costCenterId !== expense.costCenterId) {
        expense.costCenterId = request.costCenterId;
        updatedFields.push('costCenterId');
      }
      
      if (request.isBillable !== undefined && request.isBillable !== expense.isBillable) {
        expense.isBillable = request.isBillable;
        updatedFields.push('isBillable');
      }
      
      if (request.clientId !== undefined && request.clientId !== expense.clientId) {
        expense.clientId = request.clientId;
        updatedFields.push('clientId');
      }
      
      if (request.taxAmount !== undefined && request.taxAmount !== expense.taxAmount) {
        expense.taxAmount = request.taxAmount;
        expense.totalAmount = expense.baseAmount + expense.taxAmount + expense.tipAmount;
        updatedFields.push('taxAmount');
      }
      
      if (request.tipAmount !== undefined && request.tipAmount !== expense.tipAmount) {
        expense.tipAmount = request.tipAmount;
        expense.totalAmount = expense.baseAmount + expense.taxAmount + expense.tipAmount;
        updatedFields.push('tipAmount');
      }
      
      if (request.notes !== undefined && request.notes !== expense.notes) {
        expense.notes = request.notes;
        updatedFields.push('notes');
      }
      
      if (request.tags !== undefined && JSON.stringify(request.tags) !== JSON.stringify(expense.tags)) {
        expense.tags = request.tags;
        updatedFields.push('tags');
      }
      
      if (request.customFields !== undefined && JSON.stringify(request.customFields) !== JSON.stringify(expense.customFields)) {
        expense.customFields = { ...expense.customFields, ...request.customFields };
        updatedFields.push('customFields');
      }

      // Update metadata
      expense.lastModifiedBy = updatedBy;
      expense.updatedAt = new Date();

      // Step 3: Save the expense
      await this.em.persistAndFlush(expense);

      // Step 4: Log the update
      await this.auditLogService.logAction({
        organizationId,
        userId: updatedBy,
        userEmail: '',
        action: 'EXPENSE_UPDATED',
        resource: 'EXPENSE',
        resourceId: expense.id,
        details: {
          updatedFields,
          originalValues: this.sanitizeForAudit(originalValues),
          newValues: this.sanitizeForAudit(expense)
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'EXPENSE_MANAGEMENT',
        success: true
      });

      return {
        expense,
        validationResult
      };

    } catch (error) {
      // Log the failure
      await this.auditLogService.logAction({
        organizationId,
        userId: updatedBy,
        userEmail: '',
        action: 'EXPENSE_UPDATE_FAILED',
        resource: 'EXPENSE',
        resourceId: expenseId,
        details: {
          error: error.message,
          updateRequest: request
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async getExpense(
    expenseId: string,
    organizationId: string,
    userId: string
  ): Promise<Expense | null> {
    try {
      const expense = await this.em.findOne(Expense, {
        id: expenseId,
        organizationId
      });

      if (!expense) {
        return null;
      }

      // Check if user has permission to view this expense
      if (!this.canViewExpense(expense, userId)) {
        throw new Error('Insufficient permissions to view this expense');
      }

      // Log the access
      await this.auditLogService.logAction({
        organizationId,
        userId,
        userEmail: '',
        action: 'EXPENSE_VIEWED',
        resource: 'EXPENSE',
        resourceId: expense.id,
        details: {
          merchantName: expense.merchantName,
          amount: expense.baseAmount,
          status: expense.status
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'EXPENSE_MANAGEMENT',
        success: true
      });

      return expense;

    } catch (error) {
      // Log the failure
      await this.auditLogService.logAction({
        organizationId,
        userId,
        userEmail: '',
        action: 'EXPENSE_VIEW_FAILED',
        resource: 'EXPENSE',
        resourceId: expenseId,
        details: {
          error: error.message
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async searchExpenses(
    criteria: ExpenseSearchCriteria,
    userId: string
  ): Promise<{
    expenses: Expense[];
    total: number;
    page: number;
    pageSize: number;
    hasMore: boolean;
  }> {
    try {
      // Build query conditions
      const conditions: any = {
        organizationId: criteria.organizationId
      };

      // Add user-specific filtering if not admin
      if (!this.isAdmin(userId)) {
        conditions.employeeId = userId;
      } else if (criteria.employeeId) {
        conditions.employeeId = criteria.employeeId;
      }

      if (criteria.categoryId) {
        conditions.categoryId = criteria.categoryId;
      }

      if (criteria.status && criteria.status.length > 0) {
        conditions.status = { $in: criteria.status };
      }

      if (criteria.merchantName) {
        conditions.merchantName = { $ilike: `%${criteria.merchantName}%` };
      }

      if (criteria.minAmount !== undefined || criteria.maxAmount !== undefined) {
        conditions.baseAmount = {};
        if (criteria.minAmount !== undefined) {
          conditions.baseAmount.$gte = criteria.minAmount;
        }
        if (criteria.maxAmount !== undefined) {
          conditions.baseAmount.$lte = criteria.maxAmount;
        }
      }

      if (criteria.startDate || criteria.endDate) {
        conditions.expenseDate = {};
        if (criteria.startDate) {
          conditions.expenseDate.$gte = criteria.startDate;
        }
        if (criteria.endDate) {
          conditions.expenseDate.$lte = criteria.endDate;
        }
      }

      if (criteria.paymentMethod && criteria.paymentMethod.length > 0) {
        conditions.paymentMethod = { $in: criteria.paymentMethod };
      }

      if (criteria.projectId) {
        conditions.projectId = criteria.projectId;
      }

      if (criteria.departmentId) {
        conditions.departmentId = criteria.departmentId;
      }

      if (criteria.costCenterId) {
        conditions.costCenterId = criteria.costCenterId;
      }

      if (criteria.isBillable !== undefined) {
        conditions.isBillable = criteria.isBillable;
      }

      if (criteria.clientId) {
        conditions.clientId = criteria.clientId;
      }

      if (criteria.tags && criteria.tags.length > 0) {
        conditions.tags = { $overlap: criteria.tags };
      }

      if (criteria.isReimbursable !== undefined) {
        conditions.isReimbursable = criteria.isReimbursable;
      }

      if (criteria.approvalStatus && criteria.approvalStatus.length > 0) {
        conditions.approvalStatus = { $in: criteria.approvalStatus };
      }

      if (criteria.createdBy) {
        conditions.createdBy = criteria.createdBy;
      }

      if (criteria.lastModifiedBy) {
        conditions.lastModifiedBy = criteria.lastModifiedBy;
      }

      // Handle custom fields
      if (criteria.customFields) {
        Object.entries(criteria.customFields).forEach(([key, value]) => {
          conditions[`customFields.${key}`] = value;
        });
      }

      // Handle receipts filter
      if (criteria.hasReceipts !== undefined) {
        if (criteria.hasReceipts) {
          // Has receipts - join with receipts table
          conditions.receipts = { $exists: true };
        } else {
          // No receipts
          conditions.receipts = { $exists: false };
        }
      }

      // Set up pagination
      const limit = Math.min(criteria.limit || 50, 1000); // Max 1000 results
      const offset = criteria.offset || 0;

      // Set up sorting
      const orderBy: any = {};
      const sortBy = criteria.sortBy || 'createdAt';
      const sortOrder = criteria.sortOrder || 'DESC';
      orderBy[sortBy] = sortOrder;

      // Execute query
      const [expenses, total] = await this.em.findAndCount(Expense, conditions, {
        limit,
        offset,
        orderBy
      });

      // Log the search
      await this.auditLogService.logAction({
        organizationId: criteria.organizationId,
        userId,
        userEmail: '',
        action: 'EXPENSES_SEARCHED',
        resource: 'EXPENSE',
        resourceId: 'bulk',
        details: {
          criteria: this.sanitizeSearchCriteria(criteria),
          resultsCount: expenses.length,
          totalCount: total
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'EXPENSE_MANAGEMENT',
        success: true
      });

      return {
        expenses,
        total,
        page: Math.floor(offset / limit) + 1,
        pageSize: limit,
        hasMore: offset + limit < total
      };

    } catch (error) {
      // Log the failure
      await this.auditLogService.logAction({
        organizationId: criteria.organizationId,
        userId,
        userEmail: '',
        action: 'EXPENSES_SEARCH_FAILED',
        resource: 'EXPENSE',
        resourceId: 'bulk',
        details: {
          error: error.message,
          criteria: this.sanitizeSearchCriteria(criteria)
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async deleteExpense(
    expenseId: string,
    organizationId: string,
    deletedBy: string,
    reason?: string
  ): Promise<void> {
    try {
      const expense = await this.em.findOne(Expense, {
        id: expenseId,
        organizationId
      });

      if (!expense) {
        throw new Error('Expense not found');
      }

      // Check if expense can be deleted
      if (!this.canDeleteExpense(expense, deletedBy)) {
        throw new Error('Expense cannot be deleted in current status or by current user');
      }

      // Store expense data for audit before deletion
      const expenseData = { ...expense };

      // Soft delete - mark as cancelled instead of hard delete
      expense.status = ExpenseStatus.CANCELLED;
      expense.lastModifiedBy = deletedBy;
      expense.updatedAt = new Date();
      expense.cancellationReason = reason;
      expense.cancelledAt = new Date();
      expense.cancelledBy = deletedBy;

      await this.em.persistAndFlush(expense);

      // Log the deletion
      await this.auditLogService.logAction({
        organizationId,
        userId: deletedBy,
        userEmail: '',
        action: 'EXPENSE_DELETED',
        resource: 'EXPENSE',
        resourceId: expense.id,
        details: {
          merchantName: expenseData.merchantName,
          amount: expenseData.baseAmount,
          originalStatus: expenseData.status,
          reason: reason || 'No reason provided',
          expenseData: this.sanitizeForAudit(expenseData)
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'EXPENSE_MANAGEMENT',
        success: true
      });

    } catch (error) {
      // Log the failure
      await this.auditLogService.logAction({
        organizationId,
        userId: deletedBy,
        userEmail: '',
        action: 'EXPENSE_DELETE_FAILED',
        resource: 'EXPENSE',
        resourceId: expenseId,
        details: {
          error: error.message,
          reason
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async bulkOperations(
    operation: BulkExpenseOperation,
    organizationId: string,
    performedBy: string
  ): Promise<{
    successful: string[];
    failed: Array<{ expenseId: string; error: string }>;
    summary: {
      total: number;
      successful: number;
      failed: number;
    };
  }> {
    const successful: string[] = [];
    const failed: Array<{ expenseId: string; error: string }> = [];

    try {
      // Validate expenses exist and belong to organization
      const expenses = await this.em.find(Expense, {
        id: { $in: operation.expenseIds },
        organizationId
      });

      if (expenses.length !== operation.expenseIds.length) {
        const foundIds = expenses.map(e => e.id);
        const missingIds = operation.expenseIds.filter(id => !foundIds.includes(id));
        missingIds.forEach(id => {
          failed.push({ expenseId: id, error: 'Expense not found' });
        });
      }

      // Process each expense
      for (const expense of expenses) {
        try {
          switch (operation.operation) {
            case 'UPDATE':
              if (operation.updateData) {
                await this.updateExpense(expense.id, operation.updateData, performedBy, organizationId);
                successful.push(expense.id);
              } else {
                failed.push({ expenseId: expense.id, error: 'No update data provided' });
              }
              break;

            case 'DELETE':
              await this.deleteExpense(expense.id, organizationId, performedBy, operation.reason);
              successful.push(expense.id);
              break;

            case 'APPROVE':
              await this.updateExpenseStatus(expense.id, ExpenseStatus.APPROVED, performedBy, organizationId, operation.notes);
              successful.push(expense.id);
              break;

            case 'REJECT':
              await this.updateExpenseStatus(expense.id, ExpenseStatus.REJECTED, performedBy, organizationId, operation.notes);
              successful.push(expense.id);
              break;

            case 'SUBMIT':
              await this.updateExpenseStatus(expense.id, ExpenseStatus.SUBMITTED, performedBy, organizationId, operation.notes);
              successful.push(expense.id);
              break;

            case 'RECALL':
              await this.updateExpenseStatus(expense.id, ExpenseStatus.DRAFT, performedBy, organizationId, operation.notes);
              successful.push(expense.id);
              break;

            default:
              failed.push({ expenseId: expense.id, error: 'Invalid operation' });
          }
        } catch (error) {
          failed.push({ expenseId: expense.id, error: error.message });
        }
      }

      // Log the bulk operation
      await this.auditLogService.logAction({
        organizationId,
        userId: performedBy,
        userEmail: '',
        action: 'BULK_EXPENSE_OPERATION',
        resource: 'EXPENSE',
        resourceId: 'bulk',
        details: {
          operation: operation.operation,
          totalExpenses: operation.expenseIds.length,
          successful: successful.length,
          failed: failed.length,
          reason: operation.reason,
          notes: operation.notes
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'EXPENSE_MANAGEMENT',
        success: true
      });

      return {
        successful,
        failed,
        summary: {
          total: operation.expenseIds.length,
          successful: successful.length,
          failed: failed.length
        }
      };

    } catch (error) {
      // Log the failure
      await this.auditLogService.logAction({
        organizationId,
        userId: performedBy,
        userEmail: '',
        action: 'BULK_EXPENSE_OPERATION_FAILED',
        resource: 'EXPENSE',
        resourceId: 'bulk',
        details: {
          error: error.message,
          operation: operation.operation,
          expenseCount: operation.expenseIds.length
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async updateExpenseStatus(
    expenseId: string,
    newStatus: ExpenseStatus,
    updatedBy: string,
    organizationId: string,
    notes?: string
  ): Promise<Expense> {
    try {
      const expense = await this.em.findOne(Expense, {
        id: expenseId,
        organizationId
      });

      if (!expense) {
        throw new Error('Expense not found');
      }

      // Validate status transition
      const transition = this.getStatusTransition(expense.status, newStatus);
      if (!transition) {
        throw new Error(`Invalid status transition from ${expense.status} to ${newStatus}`);
      }

      // Check permissions
      if (!this.canPerformStatusTransition(transition, updatedBy)) {
        throw new Error('Insufficient permissions for this status transition');
      }

      const oldStatus = expense.status;
      expense.status = newStatus;
      expense.lastModifiedBy = updatedBy;
      expense.updatedAt = new Date();

      // Add status-specific fields
      if (newStatus === ExpenseStatus.APPROVED) {
        expense.approvedBy = updatedBy;
        expense.approvedAt = new Date();
        expense.approvalStatus = ApprovalStatus.APPROVED;
      } else if (newStatus === ExpenseStatus.REJECTED) {
        expense.rejectedBy = updatedBy;
        expense.rejectedAt = new Date();
        expense.rejectionReason = notes;
        expense.approvalStatus = ApprovalStatus.REJECTED;
      } else if (newStatus === ExpenseStatus.SUBMITTED) {
        expense.submittedAt = new Date();
        expense.approvalStatus = ApprovalStatus.PENDING;
      }

      // Perform automatic actions
      await this.performAutomaticActions(expense, transition);

      await this.em.persistAndFlush(expense);

      // Log the status change
      await this.auditLogService.logAction({
        organizationId,
        userId: updatedBy,
        userEmail: '',
        action: 'EXPENSE_STATUS_CHANGED',
        resource: 'EXPENSE',
        resourceId: expense.id,
        details: {
          oldStatus,
          newStatus,
          merchantName: expense.merchantName,
          amount: expense.baseAmount,
          notes
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'EXPENSE_MANAGEMENT',
        success: true
      });

      return expense;

    } catch (error) {
      // Log the failure
      await this.auditLogService.logAction({
        organizationId,
        userId: updatedBy,
        userEmail: '',
        action: 'EXPENSE_STATUS_CHANGE_FAILED',
        resource: 'EXPENSE',
        resourceId: expenseId,
        details: {
          error: error.message,
          targetStatus: newStatus,
          notes
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  private async validateExpenseData(request: CreateExpenseRequest): Promise<ExpenseValidationResult> {
    const errors = [];
    const warnings = [];

    // Required field validation
    if (!request.organizationId) {
      errors.push({
        field: 'organizationId',
        code: 'REQUIRED',
        message: 'Organization ID is required',
        severity: 'ERROR' as const
      });
    }

    if (!request.employeeId) {
      errors.push({
        field: 'employeeId',
        code: 'REQUIRED',
        message: 'Employee ID is required',
        severity: 'ERROR' as const
      });
    }

    if (!request.merchantName || request.merchantName.trim().length === 0) {
      errors.push({
        field: 'merchantName',
        code: 'REQUIRED',
        message: 'Merchant name is required',
        severity: 'ERROR' as const
      });
    }

    if (request.baseAmount === undefined || request.baseAmount === null) {
      errors.push({
        field: 'baseAmount',
        code: 'REQUIRED',
        message: 'Base amount is required',
        severity: 'ERROR' as const
      });
    }

    if (!request.currency) {
      errors.push({
        field: 'currency',
        code: 'REQUIRED',
        message: 'Currency is required',
        severity: 'ERROR' as const
      });
    }

    if (!request.expenseDate) {
      errors.push({
        field: 'expenseDate',
        code: 'REQUIRED',
        message: 'Expense date is required',
        severity: 'ERROR' as const
      });
    }

    if (!request.paymentMethod) {
      errors.push({
        field: 'paymentMethod',
        code: 'REQUIRED',
        message: 'Payment method is required',
        severity: 'ERROR' as const
      });
    }

    // Business rule validation
    if (request.baseAmount !== undefined) {
      if (request.baseAmount < 0) {
        errors.push({
          field: 'baseAmount',
          code: 'INVALID_VALUE',
          message: 'Base amount cannot be negative',
          severity: 'ERROR' as const
        });
      }

      if (request.baseAmount > 10000) {
        warnings.push({
          field: 'baseAmount',
          code: 'HIGH_AMOUNT',
          message: 'Amount exceeds $10,000 - may require additional approval',
          suggestion: 'Consider breaking down large expenses or providing additional documentation'
        });
      }

      if (request.baseAmount === 0) {
        warnings.push({
          field: 'baseAmount',
          code: 'ZERO_AMOUNT',
          message: 'Zero amount expense',
          suggestion: 'Verify that the amount is correct'
        });
      }
    }

    // Date validation
    if (request.expenseDate) {
      const now = new Date();
      const expenseDate = new Date(request.expenseDate);
      
      if (expenseDate > now) {
        errors.push({
          field: 'expenseDate',
          code: 'FUTURE_DATE',
          message: 'Expense date cannot be in the future',
          severity: 'ERROR' as const
        });
      }

      const sixMonthsAgo = new Date();
      sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
      
      if (expenseDate < sixMonthsAgo) {
        warnings.push({
          field: 'expenseDate',
          code: 'OLD_EXPENSE',
          message: 'Expense is older than 6 months',
          suggestion: 'Old expenses may not be reimbursable according to company policy'
        });
      }
    }

    // Currency validation
    const validCurrencies = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY'];
    if (request.currency && !validCurrencies.includes(request.currency)) {
      warnings.push({
        field: 'currency',
        code: 'UNSUPPORTED_CURRENCY',
        message: `Currency ${request.currency} may not be fully supported`,
        suggestion: 'Consider using a supported currency for easier processing'
      });
    }

    // Category validation
    if (request.categoryId) {
      const category = await this.em.findOne(ExpenseCategory, {
        id: request.categoryId,
        organizationId: request.organizationId
      });

      if (!category) {
        errors.push({
          field: 'categoryId',
          code: 'INVALID_CATEGORY',
          message: 'Invalid expense category',
          severity: 'ERROR' as const
        });
      } else if (!category.isActive) {
        errors.push({
          field: 'categoryId',
          code: 'INACTIVE_CATEGORY',
          message: 'Selected category is inactive',
          severity: 'ERROR' as const
        });
      }
    }

    // Tax amount validation
    if (request.taxAmount !== undefined && request.taxAmount < 0) {
      errors.push({
        field: 'taxAmount',
        code: 'INVALID_VALUE',
        message: 'Tax amount cannot be negative',
        severity: 'ERROR' as const
      });
    }

    // Tip amount validation
    if (request.tipAmount !== undefined && request.tipAmount < 0) {
      errors.push({
        field: 'tipAmount',
        code: 'INVALID_VALUE',
        message: 'Tip amount cannot be negative',
        severity: 'ERROR' as const
      });
    }

    // Merchant name validation
    if (request.merchantName && request.merchantName.length > 255) {
      errors.push({
        field: 'merchantName',
        code: 'TOO_LONG',
        message: 'Merchant name is too long (max 255 characters)',
        severity: 'ERROR' as const
      });
    }

    // Description validation
    if (request.description && request.description.length > 1000) {
      errors.push({
        field: 'description',
        code: 'TOO_LONG',
        message: 'Description is too long (max 1000 characters)',
        severity: 'ERROR' as const
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  private async buildCategorizationContext(organizationId: string, employeeId: string): Promise<any> {
    // Get recent expenses for pattern analysis
    const recentExpenses = await this.em.find(Expense, {
      organizationId,
      employeeId,
      createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } // Last 30 days
    }, {
      limit: 50,
      orderBy: { createdAt: 'DESC' }
    });

    const now = new Date();
    
    return {
      organizationId,
      employeeId,
      recentExpenses: recentExpenses.map(exp => ({
        categoryId: exp.categoryId,
        merchantName: exp.merchantName,
        amount: exp.baseAmount,
        date: exp.expenseDate
      })),
      organizationPolicies: [], // Would load from policy service
      timeContext: {
        isBusinessHours: now.getHours() >= 9 && now.getHours() <= 17,
        dayOfWeek: now.getDay(),
        season: this.getSeason(now),
        isHoliday: false // Would check against holiday calendar
      }
    };
  }

  private getSeason(date: Date): 'SPRING' | 'SUMMER' | 'FALL' | 'WINTER' {
    const month = date.getMonth() + 1;
    if (month >= 3 && month <= 5) return 'SPRING';
    if (month >= 6 && month <= 8) return 'SUMMER';
    if (month >= 9 && month <= 11) return 'FALL';
    return 'WINTER';
  }

  private canUpdateExpense(expense: Expense, userId: string): boolean {
    // Can update if:
    // 1. User is the expense owner and status is DRAFT or REJECTED
    // 2. User is admin
    // 3. User is manager and expense is in review
    
    if (this.isAdmin(userId)) return true;
    
    if (expense.employeeId === userId) {
      return [ExpenseStatus.DRAFT, ExpenseStatus.REJECTED].includes(expense.status);
    }
    
    if (this.isManager(userId)) {
      return [ExpenseStatus.SUBMITTED, ExpenseStatus.UNDER_REVIEW].includes(expense.status);
    }
    
    return false;
  }

  private canDeleteExpense(expense: Expense, userId: string): boolean {
    // Can delete if:
    // 1. User is the expense owner and status is DRAFT
    // 2. User is admin
    
    if (this.isAdmin(userId)) return true;
    
    return expense.employeeId === userId && expense.status === ExpenseStatus.DRAFT;
  }

  private canViewExpense(expense: Expense, userId: string): boolean {
    // Can view if:
    // 1. User is the expense owner
    // 2. User is admin
    // 3. User is manager in same department
    // 4. User is in finance/accounting role
    
    if (this.isAdmin(userId)) return true;
    if (expense.employeeId === userId) return true;
    if (this.isManager(userId)) return true; // Simplified - would check department
    if (this.isFinanceUser(userId)) return true;
    
    return false;
  }

  private getStatusTransition(fromStatus: ExpenseStatus, toStatus: ExpenseStatus): ExpenseStatusTransition | null {
    const transitions: ExpenseStatusTransition[] = [
      {
        fromStatus: ExpenseStatus.DRAFT,
        toStatus: ExpenseStatus.SUBMITTED,
        allowedRoles: ['EMPLOYEE', 'MANAGER', 'ADMIN'],
        requiredConditions: [
          { condition: 'HAS_REQUIRED_FIELDS', description: 'All required fields must be filled' },
          { condition: 'HAS_RECEIPT_IF_REQUIRED', description: 'Receipt required for amounts over policy limit' }
        ],
        automaticActions: [
          { action: 'SEND_NOTIFICATION', description: 'Notify manager of new expense submission' }
        ]
      },
      {
        fromStatus: ExpenseStatus.SUBMITTED,
        toStatus: ExpenseStatus.UNDER_REVIEW,
        allowedRoles: ['MANAGER', 'ADMIN'],
        requiredConditions: [],
        automaticActions: [
          { action: 'ASSIGN_REVIEWER', description: 'Assign expense to appropriate reviewer' }
        ]
      },
      {
        fromStatus: ExpenseStatus.UNDER_REVIEW,
        toStatus: ExpenseStatus.APPROVED,
        allowedRoles: ['MANAGER', 'ADMIN'],
        requiredConditions: [
          { condition: 'POLICY_COMPLIANCE', description: 'Expense must comply with company policies' }
        ],
        automaticActions: [
          { action: 'SEND_APPROVAL_NOTIFICATION', description: 'Notify employee of approval' },
          { action: 'QUEUE_FOR_PAYMENT', description: 'Add to payment processing queue' }
        ]
      },
      {
        fromStatus: ExpenseStatus.UNDER_REVIEW,
        toStatus: ExpenseStatus.REJECTED,
        allowedRoles: ['MANAGER', 'ADMIN'],
        requiredConditions: [
          { condition: 'HAS_REJECTION_REASON', description: 'Rejection reason must be provided' }
        ],
        automaticActions: [
          { action: 'SEND_REJECTION_NOTIFICATION', description: 'Notify employee of rejection with reason' }
        ]
      },
      {
        fromStatus: ExpenseStatus.APPROVED,
        toStatus: ExpenseStatus.PAID,
        allowedRoles: ['FINANCE', 'ADMIN'],
        requiredConditions: [],
        automaticActions: [
          { action: 'SEND_PAYMENT_NOTIFICATION', description: 'Notify employee of payment' },
          { action: 'CREATE_JOURNAL_ENTRY', description: 'Create accounting journal entry' }
        ]
      },
      {
        fromStatus: ExpenseStatus.REJECTED,
        toStatus: ExpenseStatus.DRAFT,
        allowedRoles: ['EMPLOYEE', 'ADMIN'],
        requiredConditions: [],
        automaticActions: []
      },
      {
        fromStatus: ExpenseStatus.SUBMITTED,
        toStatus: ExpenseStatus.DRAFT,
        allowedRoles: ['EMPLOYEE', 'ADMIN'],
        requiredConditions: [],
        automaticActions: [
          { action: 'SEND_RECALL_NOTIFICATION', description: 'Notify manager of expense recall' }
        ]
      }
    ];

    return transitions.find(t => t.fromStatus === fromStatus && t.toStatus === toStatus) || null;
  }

  private canPerformStatusTransition(transition: ExpenseStatusTransition, userId: string): boolean {
    // Simplified role checking - in production, would check actual user roles
    const userRole = this.getUserRole(userId);
    return transition.allowedRoles.includes(userRole);
  }

  private async performAutomaticActions(expense: Expense, transition: ExpenseStatusTransition): Promise<void> {
    for (const action of transition.automaticActions) {
      try {
        switch (action.action) {
          case 'SEND_NOTIFICATION':
          case 'SEND_APPROVAL_NOTIFICATION':
          case 'SEND_REJECTION_NOTIFICATION':
          case 'SEND_PAYMENT_NOTIFICATION':
          case 'SEND_RECALL_NOTIFICATION':
            // Would integrate with notification service
            console.log(`Sending notification: ${action.description}`);
            break;
          
          case 'ASSIGN_REVIEWER':
            // Would assign to appropriate reviewer based on amount/department
            console.log(`Assigning reviewer: ${action.description}`);
            break;
          
          case 'QUEUE_FOR_PAYMENT':
            // Would add to payment processing queue
            console.log(`Queuing for payment: ${action.description}`);
            break;
          
          case 'CREATE_JOURNAL_ENTRY':
            // Would create accounting journal entry
            console.log(`Creating journal entry: ${action.description}`);
            break;
        }
      } catch (error) {
        console.warn(`Failed to perform automatic action ${action.action}:`, error.message);
      }
    }
  }

  private sanitizeForAudit(obj: any): any {
    // Remove sensitive fields and large objects for audit logging
    const sanitized = { ...obj };
    delete sanitized.customFields;
    delete sanitized.receipts;
    return sanitized;
  }

  private sanitizeSearchCriteria(criteria: ExpenseSearchCriteria): any {
    // Remove sensitive information from search criteria for audit
    const sanitized = { ...criteria };
    delete sanitized.customFields;
    return sanitized;
  }

  private isAdmin(userId: string): boolean {
    // Simplified - would check actual user roles
    return userId.includes('admin');
  }

  private isManager(userId: string): boolean {
    // Simplified - would check actual user roles
    return userId.includes('manager') || this.isAdmin(userId);
  }

  private isFinanceUser(userId: string): boolean {
    // Simplified - would check actual user roles
    return userId.includes('finance') || this.isAdmin(userId);
  }

  private getUserRole(userId: string): string {
    // Simplified role determination
    if (this.isAdmin(userId)) return 'ADMIN';
    if (this.isFinanceUser(userId)) return 'FINANCE';
    if (this.isManager(userId)) return 'MANAGER';
    return 'EMPLOYEE';
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
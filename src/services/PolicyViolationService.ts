import { EntityManager } from '@mikro-orm/core';
import { PolicyEngineService, PolicyRule, PolicyCondition, PolicyAction, PolicyViolation } from './PolicyEngineService';
import { logger, LogCategory } from '../utils/logger';

export interface ExpenseData {
  id: string;
  amount: number;
  currency: string;
  category: string;
  description: string;
  date: Date;
  userId: string;
  userRole: string;
  department: string;
  hasReceipt: boolean;
  receiptUrl?: string;
  projectId?: string;
  clientId?: string;
  metadata: Record<string, any>;
}

export interface ViolationCheckResult {
  hasViolations: boolean;
  violations: PolicyViolation[];
  warnings: PolicyViolation[];
  isBlocked: boolean;
  requiresApproval: boolean;
  requiresReceipt: boolean;
  summary: {
    totalRulesChecked: number;
    violatedRules: number;
    criticalViolations: number;
    warningViolations: number;
  };
}

export class PolicyViolationService {
  private policyEngineService: PolicyEngineService;

  constructor(private em: EntityManager) {
    this.policyEngineService = new PolicyEngineService(em);
  }

  /**
   * Check expense against all applicable policy rules
   */
  async checkExpenseViolations(
    expenseData: ExpenseData, 
    organizationId: string
  ): Promise<ViolationCheckResult> {
    try {
      const rules = await this.policyEngineService.getPolicyRules(organizationId, true);
      const violations: PolicyViolation[] = [];
      const warnings: PolicyViolation[] = [];
      let isBlocked = false;
      let requiresApproval = false;
      let requiresReceipt = false;

      logger.info(LogCategory.POLICY, 'Checking expense against policy rules', {
        expenseId: expenseData.id,
        organizationId,
        rulesCount: rules.length
      });

      for (const rule of rules) {
        const ruleResult = await this.checkRuleViolation(expenseData, rule);
        
        if (ruleResult.isViolated) {
          const violation: PolicyViolation = {
            id: this.generateViolationId(),
            expenseId: expenseData.id,
            policyRuleId: rule.id,
            violationType: rule.type,
            severity: ruleResult.severity,
            message: ruleResult.message,
            isBlocking: ruleResult.isBlocking,
            detectedAt: new Date(),
            metadata: ruleResult.metadata
          };

          if (ruleResult.isBlocking || ruleResult.severity === 'critical') {
            violations.push(violation);
            isBlocked = true;
          } else {
            warnings.push(violation);
          }

          // Check for special requirements
          if (ruleResult.requiresApproval) {
            requiresApproval = true;
          }
          if (ruleResult.requiresReceipt) {
            requiresReceipt = true;
          }

          // Store violation for audit trail
          await this.storeViolation(violation);
        }
      }

      const result: ViolationCheckResult = {
        hasViolations: violations.length > 0 || warnings.length > 0,
        violations,
        warnings,
        isBlocked,
        requiresApproval,
        requiresReceipt,
        summary: {
          totalRulesChecked: rules.length,
          violatedRules: violations.length + warnings.length,
          criticalViolations: violations.filter(v => v.severity === 'critical').length,
          warningViolations: warnings.length
        }
      };

      logger.info(LogCategory.POLICY, 'Policy violation check completed', {
        expenseId: expenseData.id,
        hasViolations: result.hasViolations,
        isBlocked: result.isBlocked,
        violationsCount: violations.length,
        warningsCount: warnings.length
      });

      return result;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to check expense violations', 
        { expenseId: expenseData.id, organizationId }, error as Error);
      throw error;
    }
  }

  /**
   * Check a single rule against expense data
   */
  private async checkRuleViolation(
    expenseData: ExpenseData, 
    rule: PolicyRule
  ): Promise<{
    isViolated: boolean;
    severity: 'low' | 'medium' | 'high' | 'critical';
    message: string;
    isBlocking: boolean;
    requiresApproval: boolean;
    requiresReceipt: boolean;
    metadata: Record<string, any>;
  }> {
    try {
      // Check if all conditions are met
      const conditionsResult = await this.evaluateConditions(expenseData, rule.conditions);
      
      if (!conditionsResult.allConditionsMet) {
        return {
          isViolated: false,
          severity: 'low',
          message: '',
          isBlocking: false,
          requiresApproval: false,
          requiresReceipt: false,
          metadata: {}
        };
      }

      // If conditions are met, determine the violation details from actions
      const actionResult = this.processActions(rule.actions);

      return {
        isViolated: true,
        severity: actionResult.severity,
        message: actionResult.message,
        isBlocking: actionResult.isBlocking,
        requiresApproval: actionResult.requiresApproval,
        requiresReceipt: actionResult.requiresReceipt,
        metadata: {
          ruleType: rule.type,
          ruleName: rule.name,
          conditionsEvaluated: conditionsResult.evaluatedConditions,
          ...actionResult.metadata
        }
      };
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to check rule violation', 
        { expenseId: expenseData.id, ruleId: rule.id }, error as Error);
      throw error;
    }
  }

  /**
   * Evaluate policy conditions against expense data
   */
  private async evaluateConditions(
    expenseData: ExpenseData, 
    conditions: PolicyCondition[]
  ): Promise<{
    allConditionsMet: boolean;
    evaluatedConditions: Array<{ condition: PolicyCondition; result: boolean; value: any }>;
  }> {
    const evaluatedConditions: Array<{ condition: PolicyCondition; result: boolean; value: any }> = [];
    let allConditionsMet = true;
    let currentLogicalOperator: 'AND' | 'OR' = 'AND';

    for (const condition of conditions) {
      const fieldValue = await this.getFieldValue(expenseData, condition.field);
      const conditionResult = this.evaluateCondition(fieldValue, condition);

      evaluatedConditions.push({
        condition,
        result: conditionResult,
        value: fieldValue
      });

      // Apply logical operators
      if (condition.logicalOperator) {
        currentLogicalOperator = condition.logicalOperator;
      }

      if (currentLogicalOperator === 'AND') {
        allConditionsMet = allConditionsMet && conditionResult;
      } else if (currentLogicalOperator === 'OR') {
        allConditionsMet = allConditionsMet || conditionResult;
      }
    }

    return { allConditionsMet, evaluatedConditions };
  }

  /**
   * Get field value from expense data
   */
  private async getFieldValue(expenseData: ExpenseData, field: string): Promise<any> {
    switch (field) {
      case 'amount':
        return expenseData.amount;
      case 'category':
        return expenseData.category;
      case 'date':
        return expenseData.date;
      case 'user_role':
        return expenseData.userRole;
      case 'department':
        return expenseData.department;
      case 'has_receipt':
        return expenseData.hasReceipt;
      case 'description':
        return expenseData.description;
      case 'currency':
        return expenseData.currency;
      case 'daily_total':
        // Calculate daily total for the user and category
        return await this.calculateDailyTotal(expenseData);
      case 'monthly_total':
        // Calculate monthly total for the user and category
        return await this.calculateMonthlyTotal(expenseData);
      case 'project_id':
        return expenseData.projectId;
      case 'client_id':
        return expenseData.clientId;
      default:
        // Check metadata for custom fields
        return expenseData.metadata[field];
    }
  }

  /**
   * Evaluate a single condition
   */
  private evaluateCondition(fieldValue: any, condition: PolicyCondition): boolean {
    const { operator, value } = condition;

    switch (operator) {
      case 'equals':
        return fieldValue === value;
      case 'not_equals':
        return fieldValue !== value;
      case 'greater_than':
        return Number(fieldValue) > Number(value);
      case 'less_than':
        return Number(fieldValue) < Number(value);
      case 'contains':
        return String(fieldValue).toLowerCase().includes(String(value).toLowerCase());
      case 'in':
        return Array.isArray(value) && value.includes(fieldValue);
      case 'not_in':
        return Array.isArray(value) && !value.includes(fieldValue);
      case 'between':
        if (Array.isArray(value) && value.length === 2) {
          const numValue = Number(fieldValue);
          return numValue >= Number(value[0]) && numValue <= Number(value[1]);
        }
        return false;
      default:
        logger.warn(LogCategory.POLICY, 'Unknown condition operator', { operator });
        return false;
    }
  }

  /**
   * Process policy actions to determine violation details
   */
  private processActions(actions: PolicyAction[]): {
    severity: 'low' | 'medium' | 'high' | 'critical';
    message: string;
    isBlocking: boolean;
    requiresApproval: boolean;
    requiresReceipt: boolean;
    metadata: Record<string, any>;
  } {
    let highestSeverity: 'low' | 'medium' | 'high' | 'critical' = 'low';
    let messages: string[] = [];
    let isBlocking = false;
    let requiresApproval = false;
    let requiresReceipt = false;
    let metadata: Record<string, any> = {};

    const severityOrder = { low: 1, medium: 2, high: 3, critical: 4 };

    for (const action of actions) {
      messages.push(action.message);

      // Track highest severity
      if (severityOrder[action.severity] > severityOrder[highestSeverity]) {
        highestSeverity = action.severity;
      }

      // Check action types
      switch (action.type) {
        case 'block':
          isBlocking = true;
          break;
        case 'require_approval':
          requiresApproval = true;
          break;
        case 'require_receipt':
          requiresReceipt = true;
          break;
      }

      // Merge metadata
      if (action.metadata) {
        metadata = { ...metadata, ...action.metadata };
      }
    }

    return {
      severity: highestSeverity,
      message: messages.join('; '),
      isBlocking,
      requiresApproval,
      requiresReceipt,
      metadata
    };
  }

  /**
   * Calculate daily total for user and category
   */
  private async calculateDailyTotal(expenseData: ExpenseData): Promise<number> {
    // This would query the database for daily totals
    // For now, return a mock value
    return 50; // Mock daily total
  }

  /**
   * Calculate monthly total for user and category
   */
  private async calculateMonthlyTotal(expenseData: ExpenseData): Promise<number> {
    // This would query the database for monthly totals
    // For now, return a mock value
    return 1500; // Mock monthly total
  }

  /**
   * Store violation for audit trail
   */
  private async storeViolation(violation: PolicyViolation): Promise<void> {
    // Implementation would store the violation in your database
    // For now, this is a placeholder
    logger.info(LogCategory.POLICY, 'Policy violation stored', {
      violationId: violation.id,
      expenseId: violation.expenseId,
      severity: violation.severity
    });
  }

  /**
   * Generate unique violation ID
   */
  private generateViolationId(): string {
    return `violation_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Get violations for an expense
   */
  async getExpenseViolations(expenseId: string): Promise<PolicyViolation[]> {
    try {
      // Implementation would load violations from database
      // For now, return empty array
      return [];
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get expense violations', 
        { expenseId }, error as Error);
      throw error;
    }
  }

  /**
   * Resolve a policy violation
   */
  async resolveViolation(
    violationId: string, 
    resolvedBy: string, 
    resolution: string
  ): Promise<void> {
    try {
      // Implementation would update the violation in database
      logger.info(LogCategory.POLICY, 'Policy violation resolved', {
        violationId,
        resolvedBy,
        resolution
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to resolve violation', 
        { violationId, resolvedBy }, error as Error);
      throw error;
    }
  }
}
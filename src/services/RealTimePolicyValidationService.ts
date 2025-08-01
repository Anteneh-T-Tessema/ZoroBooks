import { EntityManager } from '@mikro-orm/core';
import { PolicyViolationService, ExpenseData, ViolationCheckResult } from './PolicyViolationService';
import { PolicyEngineService, PolicyExemption } from './PolicyEngineService';
import { logger, LogCategory } from '../utils/logger';

export interface PolicyValidationResult {
  isValid: boolean;
  canProceed: boolean;
  violations: PolicyViolation[];
  warnings: PolicyWarning[];
  requirements: PolicyRequirement[];
  complianceScore: number;
  exemptionsApplied: PolicyExemption[];
  nextSteps: string[];
}

export interface PolicyViolation {
  id: string;
  ruleId: string;
  ruleName: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  isBlocking: boolean;
  canOverride: boolean;
  overrideRequiresApproval: boolean;
  suggestedActions: string[];
}

export interface PolicyWarning {
  id: string;
  ruleId: string;
  ruleName: string;
  message: string;
  suggestedActions: string[];
  canIgnore: boolean;
}

export interface PolicyRequirement {
  type: 'receipt' | 'approval' | 'documentation' | 'categorization' | 'justification';
  message: string;
  isRequired: boolean;
  canBypass: boolean;
  bypassRequiresApproval: boolean;
}

export interface PolicyException {
  id: string;
  expenseId: string;
  violationId: string;
  requestedBy: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  approvedAt?: Date;
  expiresAt?: Date;
}

export interface ComplianceScoreFactors {
  policyAdherence: number;
  receiptCompliance: number;
  approvalCompliance: number;
  timingCompliance: number;
  categoryAccuracy: number;
  overallScore: number;
}

export class RealTimePolicyValidationService {
  private policyViolationService: PolicyViolationService;
  private policyEngineService: PolicyEngineService;

  constructor(private em: EntityManager) {
    this.policyViolationService = new PolicyViolationService(em);
    this.policyEngineService = new PolicyEngineService(em);
  }

  /**
   * Validate expense in real-time during creation/update
   */
  async validateExpenseRealTime(
    expenseData: ExpenseData,
    organizationId: string,
    userId: string
  ): Promise<PolicyValidationResult> {
    try {
      logger.info(LogCategory.POLICY, 'Starting real-time policy validation', {
        expenseId: expenseData.id,
        organizationId,
        userId,
        amount: expenseData.amount,
        category: expenseData.category
      });

      // Get applicable exemptions for the user
      const exemptions = await this.getApplicableExemptions(userId, organizationId);

      // Run policy violation check
      const violationResult = await this.policyViolationService.checkExpenseViolations(
        expenseData,
        organizationId
      );

      // Apply exemptions to filter out violations
      const filteredViolations = await this.applyExemptions(violationResult, exemptions);

      // Convert to validation format
      const violations = this.convertToValidationViolations(filteredViolations.violations);
      const warnings = this.convertToValidationWarnings(filteredViolations.warnings);

      // Determine requirements
      const requirements = this.determineRequirements(filteredViolations);

      // Calculate compliance score
      const complianceScore = await this.calculateComplianceScore(
        expenseData,
        filteredViolations,
        organizationId
      );

      // Determine if expense can proceed
      const canProceed = this.canExpenseProceed(violations, requirements);

      // Generate next steps
      const nextSteps = this.generateNextSteps(violations, warnings, requirements);

      const result: PolicyValidationResult = {
        isValid: violations.length === 0,
        canProceed,
        violations,
        warnings,
        requirements,
        complianceScore,
        exemptionsApplied: exemptions,
        nextSteps
      };

      logger.info(LogCategory.POLICY, 'Real-time policy validation completed', {
        expenseId: expenseData.id,
        isValid: result.isValid,
        canProceed: result.canProceed,
        violationsCount: violations.length,
        warningsCount: warnings.length,
        complianceScore: result.complianceScore
      });

      return result;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Real-time policy validation failed', 
        { expenseId: expenseData.id, organizationId, userId }, error as Error);
      throw error;
    }
  }

  /**
   * Request policy exception for a violation
   */
  async requestPolicyException(
    expenseId: string,
    violationId: string,
    requestedBy: string,
    reason: string,
    organizationId: string
  ): Promise<PolicyException> {
    try {
      const exception: PolicyException = {
        id: this.generateExceptionId(),
        expenseId,
        violationId,
        requestedBy,
        reason,
        status: 'pending'
      };

      await this.storePolicyException(exception);

      // Notify approvers
      await this.notifyExceptionApprovers(exception, organizationId);

      logger.info(LogCategory.POLICY, 'Policy exception requested', {
        exceptionId: exception.id,
        expenseId,
        violationId,
        requestedBy
      });

      return exception;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to request policy exception', 
        { expenseId, violationId, requestedBy }, error as Error);
      throw error;
    }
  }

  /**
   * Approve or reject policy exception
   */
  async processPolicyException(
    exceptionId: string,
    approvedBy: string,
    decision: 'approved' | 'rejected',
    comments?: string
  ): Promise<PolicyException> {
    try {
      const exception = await this.getPolicyException(exceptionId);
      if (!exception) {
        throw new Error(`Policy exception not found: ${exceptionId}`);
      }

      exception.status = decision;
      exception.approvedBy = approvedBy;
      exception.approvedAt = new Date();

      if (decision === 'approved') {
        // Set expiration date (e.g., 30 days from approval)
        exception.expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      }

      await this.updatePolicyException(exception);

      // Notify requester
      await this.notifyExceptionDecision(exception, comments);

      logger.info(LogCategory.POLICY, 'Policy exception processed', {
        exceptionId,
        decision,
        approvedBy
      });

      return exception;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to process policy exception', 
        { exceptionId, approvedBy, decision }, error as Error);
      throw error;
    }
  }

  /**
   * Get policy validation preview (before saving expense)
   */
  async getValidationPreview(
    expenseData: Partial<ExpenseData>,
    organizationId: string,
    userId: string
  ): Promise<{
    estimatedCompliance: number;
    potentialViolations: string[];
    recommendations: string[];
    requiredFields: string[];
  }> {
    try {
      // Create temporary expense data for validation
      const tempExpenseData: ExpenseData = {
        id: 'preview_' + Date.now(),
        amount: expenseData.amount || 0,
        currency: expenseData.currency || 'USD',
        category: expenseData.category || 'uncategorized',
        description: expenseData.description || '',
        date: expenseData.date || new Date(),
        userId: expenseData.userId || userId,
        userRole: expenseData.userRole || 'employee',
        department: expenseData.department || 'unknown',
        hasReceipt: expenseData.hasReceipt || false,
        receiptUrl: expenseData.receiptUrl,
        projectId: expenseData.projectId,
        clientId: expenseData.clientId,
        metadata: expenseData.metadata || {}
      };

      const validation = await this.validateExpenseRealTime(
        tempExpenseData,
        organizationId,
        userId
      );

      const potentialViolations = validation.violations.map(v => v.message);
      const recommendations = this.generateRecommendations(validation);
      const requiredFields = this.identifyRequiredFields(validation);

      return {
        estimatedCompliance: validation.complianceScore,
        potentialViolations,
        recommendations,
        requiredFields
      };
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get validation preview', 
        { organizationId, userId }, error as Error);
      throw error;
    }
  }

  /**
   * Get applicable exemptions for a user
   */
  private async getApplicableExemptions(
    userId: string,
    organizationId: string
  ): Promise<PolicyExemption[]> {
    try {
      // This would query the database for active exemptions
      // For now, return empty array
      return [];
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get applicable exemptions', 
        { userId, organizationId }, error as Error);
      return [];
    }
  }

  /**
   * Apply exemptions to filter violations
   */
  private async applyExemptions(
    violationResult: ViolationCheckResult,
    exemptions: PolicyExemption[]
  ): Promise<ViolationCheckResult> {
    if (exemptions.length === 0) {
      return violationResult;
    }

    const exemptRuleIds = new Set(
      exemptions.flatMap(e => e.policyRuleIds)
    );

    const filteredViolations = violationResult.violations.filter(
      v => !exemptRuleIds.has(v.policyRuleId)
    );

    const filteredWarnings = violationResult.warnings.filter(
      w => !exemptRuleIds.has(w.policyRuleId)
    );

    return {
      ...violationResult,
      violations: filteredViolations,
      warnings: filteredWarnings,
      hasViolations: filteredViolations.length > 0 || filteredWarnings.length > 0
    };
  }

  /**
   * Convert violation service violations to validation violations
   */
  private convertToValidationViolations(
    violations: any[]
  ): PolicyViolation[] {
    return violations.map(v => ({
      id: v.id,
      ruleId: v.policyRuleId,
      ruleName: v.metadata?.ruleName || 'Unknown Rule',
      severity: v.severity,
      message: v.message,
      isBlocking: v.isBlocking,
      canOverride: v.severity !== 'critical',
      overrideRequiresApproval: v.severity === 'high' || v.severity === 'critical',
      suggestedActions: this.generateSuggestedActions(v)
    }));
  }

  /**
   * Convert violation service warnings to validation warnings
   */
  private convertToValidationWarnings(
    warnings: any[]
  ): PolicyWarning[] {
    return warnings.map(w => ({
      id: w.id,
      ruleId: w.policyRuleId,
      ruleName: w.metadata?.ruleName || 'Unknown Rule',
      message: w.message,
      suggestedActions: this.generateSuggestedActions(w),
      canIgnore: w.severity === 'low'
    }));
  }

  /**
   * Determine requirements from violation result
   */
  private determineRequirements(
    violationResult: ViolationCheckResult
  ): PolicyRequirement[] {
    const requirements: PolicyRequirement[] = [];

    if (violationResult.requiresReceipt) {
      requirements.push({
        type: 'receipt',
        message: 'Receipt is required for this expense',
        isRequired: true,
        canBypass: false,
        bypassRequiresApproval: false
      });
    }

    if (violationResult.requiresApproval) {
      requirements.push({
        type: 'approval',
        message: 'Manager approval is required for this expense',
        isRequired: true,
        canBypass: false,
        bypassRequiresApproval: false
      });
    }

    return requirements;
  }

  /**
   * Calculate compliance score
   */
  private async calculateComplianceScore(
    expenseData: ExpenseData,
    violationResult: ViolationCheckResult,
    organizationId: string
  ): Promise<number> {
    const factors: ComplianceScoreFactors = {
      policyAdherence: this.calculatePolicyAdherenceScore(violationResult),
      receiptCompliance: this.calculateReceiptComplianceScore(expenseData),
      approvalCompliance: this.calculateApprovalComplianceScore(expenseData),
      timingCompliance: this.calculateTimingComplianceScore(expenseData),
      categoryAccuracy: this.calculateCategoryAccuracyScore(expenseData),
      overallScore: 0
    };

    // Weighted average
    factors.overallScore = (
      factors.policyAdherence * 0.3 +
      factors.receiptCompliance * 0.25 +
      factors.approvalCompliance * 0.2 +
      factors.timingCompliance * 0.15 +
      factors.categoryAccuracy * 0.1
    );

    return Math.round(factors.overallScore);
  }

  /**
   * Calculate policy adherence score
   */
  private calculatePolicyAdherenceScore(violationResult: ViolationCheckResult): number {
    if (violationResult.summary.totalRulesChecked === 0) return 100;

    const violationPenalty = violationResult.violations.reduce((penalty, v) => {
      switch (v.severity) {
        case 'critical': return penalty + 40;
        case 'high': return penalty + 25;
        case 'medium': return penalty + 15;
        case 'low': return penalty + 5;
        default: return penalty;
      }
    }, 0);

    const warningPenalty = violationResult.warnings.length * 5;
    const totalPenalty = violationPenalty + warningPenalty;

    return Math.max(0, 100 - totalPenalty);
  }

  /**
   * Calculate receipt compliance score
   */
  private calculateReceiptComplianceScore(expenseData: ExpenseData): number {
    if (expenseData.amount < 25) return 100; // No receipt required for small amounts
    return expenseData.hasReceipt ? 100 : 0;
  }

  /**
   * Calculate approval compliance score
   */
  private calculateApprovalComplianceScore(expenseData: ExpenseData): number {
    // This would check if required approvals are in place
    // For now, return a default score
    return 85;
  }

  /**
   * Calculate timing compliance score
   */
  private calculateTimingComplianceScore(expenseData: ExpenseData): number {
    const daysSinceExpense = Math.floor(
      (Date.now() - expenseData.date.getTime()) / (1000 * 60 * 60 * 24)
    );

    if (daysSinceExpense <= 7) return 100;
    if (daysSinceExpense <= 14) return 85;
    if (daysSinceExpense <= 30) return 70;
    return 50;
  }

  /**
   * Calculate category accuracy score
   */
  private calculateCategoryAccuracyScore(expenseData: ExpenseData): number {
    // This would use AI to verify category accuracy
    // For now, return a default score
    return 90;
  }

  /**
   * Determine if expense can proceed
   */
  private canExpenseProceed(
    violations: PolicyViolation[],
    requirements: PolicyRequirement[]
  ): boolean {
    // Check for blocking violations
    const hasBlockingViolations = violations.some(v => v.isBlocking);
    if (hasBlockingViolations) return false;

    // Check for unfulfilled requirements
    const hasUnfulfilledRequirements = requirements.some(r => r.isRequired && !r.canBypass);
    if (hasUnfulfilledRequirements) return false;

    return true;
  }

  /**
   * Generate next steps for the user
   */
  private generateNextSteps(
    violations: PolicyViolation[],
    warnings: PolicyWarning[],
    requirements: PolicyRequirement[]
  ): string[] {
    const steps: string[] = [];

    // Handle violations
    violations.forEach(v => {
      if (v.isBlocking) {
        steps.push(`REQUIRED: ${v.message}`);
      } else if (v.canOverride) {
        steps.push(`Consider: ${v.message} (can be overridden)`);
      }
    });

    // Handle requirements
    requirements.forEach(r => {
      if (r.isRequired) {
        steps.push(`REQUIRED: ${r.message}`);
      }
    });

    // Handle warnings
    warnings.forEach(w => {
      steps.push(`WARNING: ${w.message}`);
    });

    if (steps.length === 0) {
      steps.push('Expense meets all policy requirements and can be submitted.');
    }

    return steps;
  }

  /**
   * Generate suggested actions for violations
   */
  private generateSuggestedActions(violation: any): string[] {
    const actions: string[] = [];

    switch (violation.violationType) {
      case 'receipt_required':
        actions.push('Upload a receipt for this expense');
        actions.push('Contact your manager if receipt is unavailable');
        break;
      case 'spending_limit':
        actions.push('Reduce the expense amount');
        actions.push('Split the expense across multiple entries');
        actions.push('Request approval for amount over limit');
        break;
      case 'approval_threshold':
        actions.push('Submit for manager approval');
        actions.push('Provide additional justification');
        break;
      case 'category_restriction':
        actions.push('Change expense category');
        actions.push('Verify this is a business expense');
        break;
      default:
        actions.push('Review expense details');
        actions.push('Contact policy administrator');
    }

    return actions;
  }

  /**
   * Generate recommendations based on validation result
   */
  private generateRecommendations(validation: PolicyValidationResult): string[] {
    const recommendations: string[] = [];

    if (validation.complianceScore < 70) {
      recommendations.push('Consider reviewing expense details to improve compliance');
    }

    if (validation.violations.length > 0) {
      recommendations.push('Address policy violations before submitting');
    }

    if (validation.warnings.length > 0) {
      recommendations.push('Review warnings to ensure expense accuracy');
    }

    return recommendations;
  }

  /**
   * Identify required fields based on validation
   */
  private identifyRequiredFields(validation: PolicyValidationResult): string[] {
    const fields: string[] = [];

    validation.requirements.forEach(req => {
      switch (req.type) {
        case 'receipt':
          fields.push('receipt');
          break;
        case 'approval':
          fields.push('manager_approval');
          break;
        case 'documentation':
          fields.push('supporting_documents');
          break;
        case 'justification':
          fields.push('business_justification');
          break;
      }
    });

    return fields;
  }

  // Database operations (placeholders)
  private generateExceptionId(): string {
    return `exception_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private async storePolicyException(exception: PolicyException): Promise<void> {
    // Implementation would store in database
  }

  private async getPolicyException(exceptionId: string): Promise<PolicyException | null> {
    // Implementation would load from database
    return null;
  }

  private async updatePolicyException(exception: PolicyException): Promise<void> {
    // Implementation would update in database
  }

  private async notifyExceptionApprovers(exception: PolicyException, organizationId: string): Promise<void> {
    // Implementation would send notifications
  }

  private async notifyExceptionDecision(exception: PolicyException, comments?: string): Promise<void> {
    // Implementation would send notifications
  }
}
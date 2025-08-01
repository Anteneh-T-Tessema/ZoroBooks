import { EntityManager } from '@mikro-orm/core';
import { logger, LogCategory } from '../utils/logger';

export interface PolicyRule {
  id: string;
  name: string;
  description: string;
  type: 'spending_limit' | 'receipt_required' | 'category_restriction' | 'approval_threshold' | 'time_restriction' | 'custom';
  isActive: boolean;
  priority: number;
  conditions: PolicyCondition[];
  actions: PolicyAction[];
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export interface PolicyCondition {
  field: string; // e.g., 'amount', 'category', 'date', 'user_role', 'department'
  operator: 'equals' | 'not_equals' | 'greater_than' | 'less_than' | 'contains' | 'in' | 'not_in' | 'between';
  value: any;
  logicalOperator?: 'AND' | 'OR';
}

export interface PolicyAction {
  type: 'block' | 'warn' | 'require_approval' | 'require_receipt' | 'flag_for_review' | 'auto_categorize';
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  metadata?: Record<string, any>;
}

export interface PolicyViolation {
  id: string;
  expenseId: string;
  policyRuleId: string;
  violationType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  isBlocking: boolean;
  detectedAt: Date;
  resolvedAt?: Date;
  resolvedBy?: string;
  resolution?: string;
  metadata: Record<string, any>;
}

export interface PolicyTemplate {
  id: string;
  name: string;
  description: string;
  category: 'corporate' | 'government' | 'nonprofit' | 'startup' | 'custom';
  rules: Omit<PolicyRule, 'id' | 'createdAt' | 'updatedAt' | 'createdBy'>[];
  isDefault: boolean;
}

export interface PolicyConfiguration {
  organizationId: string;
  activeRules: PolicyRule[];
  globalSettings: {
    strictMode: boolean;
    allowPolicyOverrides: boolean;
    requireManagerApprovalForViolations: boolean;
    autoBlockCriticalViolations: boolean;
    notificationSettings: {
      emailNotifications: boolean;
      slackNotifications: boolean;
      smsNotifications: boolean;
    };
  };
  exemptions: PolicyExemption[];
}

export interface PolicyExemption {
  id: string;
  userId?: string;
  department?: string;
  role?: string;
  policyRuleIds: string[];
  reason: string;
  validFrom: Date;
  validTo: Date;
  approvedBy: string;
  isActive: boolean;
}

export class PolicyEngineService {
  constructor(private em: EntityManager) {}

  /**
   * Create a new policy rule
   */
  async createPolicyRule(rule: Omit<PolicyRule, 'id' | 'createdAt' | 'updatedAt'>): Promise<PolicyRule> {
    try {
      const newRule: PolicyRule = {
        ...rule,
        id: this.generateId(),
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Validate rule structure
      this.validatePolicyRule(newRule);

      // Store in database (implementation would depend on your entity structure)
      await this.storePolicyRule(newRule);

      logger.info(LogCategory.POLICY, 'Policy rule created', {
        ruleId: newRule.id,
        ruleName: newRule.name,
        ruleType: newRule.type,
        createdBy: newRule.createdBy
      });

      return newRule;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to create policy rule', { rule }, error as Error);
      throw error;
    }
  }

  /**
   * Update an existing policy rule
   */
  async updatePolicyRule(ruleId: string, updates: Partial<PolicyRule>): Promise<PolicyRule> {
    try {
      const existingRule = await this.getPolicyRule(ruleId);
      if (!existingRule) {
        throw new Error(`Policy rule not found: ${ruleId}`);
      }

      const updatedRule: PolicyRule = {
        ...existingRule,
        ...updates,
        id: ruleId, // Ensure ID doesn't change
        updatedAt: new Date()
      };

      this.validatePolicyRule(updatedRule);
      await this.storePolicyRule(updatedRule);

      logger.info(LogCategory.POLICY, 'Policy rule updated', {
        ruleId,
        updates: Object.keys(updates)
      });

      return updatedRule;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to update policy rule', { ruleId, updates }, error as Error);
      throw error;
    }
  }

  /**
   * Delete a policy rule
   */
  async deletePolicyRule(ruleId: string): Promise<void> {
    try {
      const rule = await this.getPolicyRule(ruleId);
      if (!rule) {
        throw new Error(`Policy rule not found: ${ruleId}`);
      }

      await this.removePolicyRule(ruleId);

      logger.info(LogCategory.POLICY, 'Policy rule deleted', {
        ruleId,
        ruleName: rule.name
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to delete policy rule', { ruleId }, error as Error);
      throw error;
    }
  }

  /**
   * Get all policy rules for an organization
   */
  async getPolicyRules(organizationId: string, activeOnly: boolean = false): Promise<PolicyRule[]> {
    try {
      const rules = await this.loadPolicyRules(organizationId);
      
      if (activeOnly) {
        return rules.filter(rule => rule.isActive);
      }

      return rules.sort((a, b) => a.priority - b.priority);
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy rules', { organizationId }, error as Error);
      throw error;
    }
  }

  /**
   * Get a specific policy rule
   */
  async getPolicyRule(ruleId: string): Promise<PolicyRule | null> {
    try {
      return await this.loadPolicyRule(ruleId);
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy rule', { ruleId }, error as Error);
      throw error;
    }
  }

  /**
   * Create policy configuration from template
   */
  async createConfigurationFromTemplate(
    organizationId: string, 
    templateId: string, 
    customizations?: Partial<PolicyConfiguration>
  ): Promise<PolicyConfiguration> {
    try {
      const template = await this.getPolicyTemplate(templateId);
      if (!template) {
        throw new Error(`Policy template not found: ${templateId}`);
      }

      const rules: PolicyRule[] = template.rules.map(rule => ({
        ...rule,
        id: this.generateId(),
        createdAt: new Date(),
        updatedAt: new Date(),
        createdBy: 'system'
      }));

      const configuration: PolicyConfiguration = {
        organizationId,
        activeRules: rules,
        globalSettings: {
          strictMode: false,
          allowPolicyOverrides: true,
          requireManagerApprovalForViolations: true,
          autoBlockCriticalViolations: true,
          notificationSettings: {
            emailNotifications: true,
            slackNotifications: false,
            smsNotifications: false
          }
        },
        exemptions: [],
        ...customizations
      };

      await this.storePolicyConfiguration(configuration);

      logger.info(LogCategory.POLICY, 'Policy configuration created from template', {
        organizationId,
        templateId,
        rulesCount: rules.length
      });

      return configuration;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to create configuration from template', 
        { organizationId, templateId }, error as Error);
      throw error;
    }
  }

  /**
   * Get available policy templates
   */
  async getPolicyTemplates(): Promise<PolicyTemplate[]> {
    try {
      return await this.loadPolicyTemplates();
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy templates', {}, error as Error);
      throw error;
    }
  }

  /**
   * Get a specific policy template
   */
  async getPolicyTemplate(templateId: string): Promise<PolicyTemplate | null> {
    try {
      return await this.loadPolicyTemplate(templateId);
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy template', { templateId }, error as Error);
      throw error;
    }
  }

  /**
   * Create a policy exemption
   */
  async createPolicyExemption(exemption: Omit<PolicyExemption, 'id'>): Promise<PolicyExemption> {
    try {
      const newExemption: PolicyExemption = {
        ...exemption,
        id: this.generateId()
      };

      await this.storePolicyExemption(newExemption);

      logger.info(LogCategory.POLICY, 'Policy exemption created', {
        exemptionId: newExemption.id,
        userId: newExemption.userId,
        department: newExemption.department,
        policyRuleIds: newExemption.policyRuleIds
      });

      return newExemption;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to create policy exemption', { exemption }, error as Error);
      throw error;
    }
  }

  /**
   * Get policy configuration for an organization
   */
  async getPolicyConfiguration(organizationId: string): Promise<PolicyConfiguration | null> {
    try {
      return await this.loadPolicyConfiguration(organizationId);
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy configuration', { organizationId }, error as Error);
      throw error;
    }
  }

  /**
   * Update policy configuration
   */
  async updatePolicyConfiguration(
    organizationId: string, 
    updates: Partial<PolicyConfiguration>
  ): Promise<PolicyConfiguration> {
    try {
      const existing = await this.getPolicyConfiguration(organizationId);
      if (!existing) {
        throw new Error(`Policy configuration not found for organization: ${organizationId}`);
      }

      const updated: PolicyConfiguration = {
        ...existing,
        ...updates,
        organizationId // Ensure organization ID doesn't change
      };

      await this.storePolicyConfiguration(updated);

      logger.info(LogCategory.POLICY, 'Policy configuration updated', {
        organizationId,
        updates: Object.keys(updates)
      });

      return updated;
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to update policy configuration', 
        { organizationId, updates }, error as Error);
      throw error;
    }
  }

  /**
   * Validate policy rule structure
   */
  private validatePolicyRule(rule: PolicyRule): void {
    if (!rule.name || rule.name.trim().length === 0) {
      throw new Error('Policy rule name is required');
    }

    if (!rule.type) {
      throw new Error('Policy rule type is required');
    }

    if (!rule.conditions || rule.conditions.length === 0) {
      throw new Error('Policy rule must have at least one condition');
    }

    if (!rule.actions || rule.actions.length === 0) {
      throw new Error('Policy rule must have at least one action');
    }

    // Validate conditions
    for (const condition of rule.conditions) {
      if (!condition.field || !condition.operator || condition.value === undefined) {
        throw new Error('Invalid policy condition: field, operator, and value are required');
      }
    }

    // Validate actions
    for (const action of rule.actions) {
      if (!action.type || !action.severity || !action.message) {
        throw new Error('Invalid policy action: type, severity, and message are required');
      }
    }
  }

  /**
   * Generate unique ID
   */
  private generateId(): string {
    return `policy_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  // Database operations (these would be implemented based on your entity structure)
  private async storePolicyRule(rule: PolicyRule): Promise<void> {
    // Implementation would store the rule in your database
    // For now, this is a placeholder
  }

  private async loadPolicyRule(ruleId: string): Promise<PolicyRule | null> {
    // Implementation would load the rule from your database
    // For now, this is a placeholder
    return null;
  }

  private async loadPolicyRules(organizationId: string): Promise<PolicyRule[]> {
    // Implementation would load rules from your database
    // For now, this is a placeholder
    return [];
  }

  private async removePolicyRule(ruleId: string): Promise<void> {
    // Implementation would remove the rule from your database
    // For now, this is a placeholder
  }

  private async loadPolicyTemplates(): Promise<PolicyTemplate[]> {
    // Implementation would load templates from your database or configuration
    // For now, return some default templates
    return this.getDefaultPolicyTemplates();
  }

  private async loadPolicyTemplate(templateId: string): Promise<PolicyTemplate | null> {
    const templates = await this.loadPolicyTemplates();
    return templates.find(t => t.id === templateId) || null;
  }

  private async storePolicyConfiguration(config: PolicyConfiguration): Promise<void> {
    // Implementation would store the configuration in your database
    // For now, this is a placeholder
  }

  private async loadPolicyConfiguration(organizationId: string): Promise<PolicyConfiguration | null> {
    // Implementation would load the configuration from your database
    // For now, this is a placeholder
    return null;
  }

  private async storePolicyExemption(exemption: PolicyExemption): Promise<void> {
    // Implementation would store the exemption in your database
    // For now, this is a placeholder
  }

  /**
   * Get default policy templates
   */
  private getDefaultPolicyTemplates(): PolicyTemplate[] {
    return [
      {
        id: 'corporate_standard',
        name: 'Corporate Standard',
        description: 'Standard corporate expense policies with moderate controls',
        category: 'corporate',
        isDefault: true,
        rules: [
          {
            name: 'Receipt Required Over $25',
            description: 'Require receipt for expenses over $25',
            type: 'receipt_required',
            isActive: true,
            priority: 1,
            conditions: [
              {
                field: 'amount',
                operator: 'greater_than',
                value: 25
              }
            ],
            actions: [
              {
                type: 'require_receipt',
                severity: 'medium',
                message: 'Receipt is required for expenses over $25'
              }
            ]
          },
          {
            name: 'Manager Approval Over $500',
            description: 'Require manager approval for expenses over $500',
            type: 'approval_threshold',
            isActive: true,
            priority: 2,
            conditions: [
              {
                field: 'amount',
                operator: 'greater_than',
                value: 500
              }
            ],
            actions: [
              {
                type: 'require_approval',
                severity: 'high',
                message: 'Manager approval required for expenses over $500'
              }
            ]
          },
          {
            name: 'Daily Meal Limit',
            description: 'Limit daily meal expenses to $75',
            type: 'spending_limit',
            isActive: true,
            priority: 3,
            conditions: [
              {
                field: 'category',
                operator: 'equals',
                value: 'meals'
              },
              {
                field: 'daily_total',
                operator: 'greater_than',
                value: 75,
                logicalOperator: 'AND'
              }
            ],
            actions: [
              {
                type: 'warn',
                severity: 'medium',
                message: 'Daily meal expenses exceed $75 limit'
              }
            ]
          }
        ]
      },
      {
        id: 'government_strict',
        name: 'Government Strict',
        description: 'Strict government compliance policies with detailed controls',
        category: 'government',
        isDefault: false,
        rules: [
          {
            name: 'Receipt Required All Expenses',
            description: 'Require receipt for all expenses regardless of amount',
            type: 'receipt_required',
            isActive: true,
            priority: 1,
            conditions: [
              {
                field: 'amount',
                operator: 'greater_than',
                value: 0
              }
            ],
            actions: [
              {
                type: 'require_receipt',
                severity: 'critical',
                message: 'Receipt is required for all expenses'
              }
            ]
          },
          {
            name: 'Block Personal Expenses',
            description: 'Block expenses in personal categories',
            type: 'category_restriction',
            isActive: true,
            priority: 2,
            conditions: [
              {
                field: 'category',
                operator: 'in',
                value: ['personal', 'entertainment', 'gifts']
              }
            ],
            actions: [
              {
                type: 'block',
                severity: 'critical',
                message: 'Personal expenses are not allowed'
              }
            ]
          }
        ]
      },
      {
        id: 'startup_flexible',
        name: 'Startup Flexible',
        description: 'Flexible policies for startup environments with minimal restrictions',
        category: 'startup',
        isDefault: false,
        rules: [
          {
            name: 'Receipt Required Over $100',
            description: 'Require receipt for expenses over $100',
            type: 'receipt_required',
            isActive: true,
            priority: 1,
            conditions: [
              {
                field: 'amount',
                operator: 'greater_than',
                value: 100
              }
            ],
            actions: [
              {
                type: 'require_receipt',
                severity: 'low',
                message: 'Receipt recommended for expenses over $100'
              }
            ]
          },
          {
            name: 'Flag Large Expenses',
            description: 'Flag expenses over $1000 for review',
            type: 'approval_threshold',
            isActive: true,
            priority: 2,
            conditions: [
              {
                field: 'amount',
                operator: 'greater_than',
                value: 1000
              }
            ],
            actions: [
              {
                type: 'flag_for_review',
                severity: 'medium',
                message: 'Large expense flagged for review'
              }
            ]
          }
        ]
      }
    ];
  }
}
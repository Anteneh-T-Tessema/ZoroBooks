import { Request, Response } from 'express';
import { PolicyEngineService, PolicyRule, PolicyConfiguration, PolicyExemption } from '../services/PolicyEngineService';
import { logger, LogCategory } from '../utils/logger';

export class PolicyEngineController {
  private policyEngineService: PolicyEngineService;

  constructor() {
    // This would be injected in a real application
    this.policyEngineService = new PolicyEngineService(null as any);
  }

  /**
   * Create a new policy rule
   */
  async createPolicyRule(req: Request, res: Response): Promise<void> {
    try {
      const ruleData = req.body;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const rule = await this.policyEngineService.createPolicyRule({
        ...ruleData,
        createdBy: userId
      });

      res.status(201).json({
        success: true,
        data: rule,
        message: 'Policy rule created successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to create policy rule', req.body, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to create policy rule',
        message: (error as Error).message
      });
    }
  }

  /**
   * Update an existing policy rule
   */
  async updatePolicyRule(req: Request, res: Response): Promise<void> {
    try {
      const { ruleId } = req.params;
      const updates = req.body;

      const rule = await this.policyEngineService.updatePolicyRule(ruleId, updates);

      res.json({
        success: true,
        data: rule,
        message: 'Policy rule updated successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to update policy rule', 
        { ruleId: req.params.ruleId, updates: req.body }, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to update policy rule',
        message: (error as Error).message
      });
    }
  }  /*
*
   * Delete a policy rule
   */
  async deletePolicyRule(req: Request, res: Response): Promise<void> {
    try {
      const { ruleId } = req.params;

      await this.policyEngineService.deletePolicyRule(ruleId);

      res.json({
        success: true,
        message: 'Policy rule deleted successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to delete policy rule', 
        { ruleId: req.params.ruleId }, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to delete policy rule',
        message: (error as Error).message
      });
    }
  }

  /**
   * Get all policy rules for an organization
   */
  async getPolicyRules(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { activeOnly } = req.query;

      const rules = await this.policyEngineService.getPolicyRules(
        organizationId, 
        activeOnly === 'true'
      );

      res.json({
        success: true,
        data: rules,
        count: rules.length
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy rules', 
        { organizationId: req.params.organizationId }, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to get policy rules',
        message: (error as Error).message
      });
    }
  }

  /**
   * Get a specific policy rule
   */
  async getPolicyRule(req: Request, res: Response): Promise<void> {
    try {
      const { ruleId } = req.params;

      const rule = await this.policyEngineService.getPolicyRule(ruleId);

      if (!rule) {
        res.status(404).json({
          success: false,
          error: 'Policy rule not found'
        });
        return;
      }

      res.json({
        success: true,
        data: rule
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy rule', 
        { ruleId: req.params.ruleId }, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to get policy rule',
        message: (error as Error).message
      });
    }
  }

  /**
   * Get available policy templates
   */
  async getPolicyTemplates(req: Request, res: Response): Promise<void> {
    try {
      const templates = await this.policyEngineService.getPolicyTemplates();

      res.json({
        success: true,
        data: templates,
        count: templates.length
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy templates', {}, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to get policy templates',
        message: (error as Error).message
      });
    }
  }

  /**
   * Get a specific policy template
   */
  async getPolicyTemplate(req: Request, res: Response): Promise<void> {
    try {
      const { templateId } = req.params;

      const template = await this.policyEngineService.getPolicyTemplate(templateId);

      if (!template) {
        res.status(404).json({
          success: false,
          error: 'Policy template not found'
        });
        return;
      }

      res.json({
        success: true,
        data: template
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy template', 
        { templateId: req.params.templateId }, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to get policy template',
        message: (error as Error).message
      });
    }
  }

  /**
   * Create policy configuration from template
   */
  async createConfigurationFromTemplate(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, templateId } = req.body;
      const customizations = req.body.customizations || {};

      const configuration = await this.policyEngineService.createConfigurationFromTemplate(
        organizationId,
        templateId,
        customizations
      );

      res.status(201).json({
        success: true,
        data: configuration,
        message: 'Policy configuration created successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to create configuration from template', 
        req.body, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to create configuration from template',
        message: (error as Error).message
      });
    }
  }

  /**
   * Get policy configuration for an organization
   */
  async getPolicyConfiguration(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const configuration = await this.policyEngineService.getPolicyConfiguration(organizationId);

      if (!configuration) {
        res.status(404).json({
          success: false,
          error: 'Policy configuration not found'
        });
        return;
      }

      res.json({
        success: true,
        data: configuration
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to get policy configuration', 
        { organizationId: req.params.organizationId }, error as Error);
      res.status(500).json({
        success: false,
        error: 'Failed to get policy configuration',
        message: (error as Error).message
      });
    }
  }

  /**
   * Update policy configuration
   */
  async updatePolicyConfiguration(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const updates = req.body;

      const configuration = await this.policyEngineService.updatePolicyConfiguration(
        organizationId,
        updates
      );

      res.json({
        success: true,
        data: configuration,
        message: 'Policy configuration updated successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to update policy configuration', 
        { organizationId: req.params.organizationId, updates: req.body }, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to update policy configuration',
        message: (error as Error).message
      });
    }
  }

  /**
   * Create a policy exemption
   */
  async createPolicyExemption(req: Request, res: Response): Promise<void> {
    try {
      const exemptionData = req.body;
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const exemption = await this.policyEngineService.createPolicyExemption({
        ...exemptionData,
        approvedBy: userId
      });

      res.status(201).json({
        success: true,
        data: exemption,
        message: 'Policy exemption created successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to create policy exemption', 
        req.body, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to create policy exemption',
        message: (error as Error).message
      });
    }
  }

  /**
   * Test policy rules against sample data
   */
  async testPolicyRules(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, testData } = req.body;

      // This would integrate with the policy validation service
      // For now, return a mock response
      const testResults = {
        totalRules: 5,
        passedRules: 3,
        failedRules: 2,
        violations: [
          {
            ruleId: 'rule_1',
            ruleName: 'Receipt Required Over $25',
            severity: 'medium',
            message: 'Receipt is required for expenses over $25'
          }
        ]
      };

      res.json({
        success: true,
        data: testResults,
        message: 'Policy rules tested successfully'
      });
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Failed to test policy rules', 
        req.body, error as Error);
      res.status(400).json({
        success: false,
        error: 'Failed to test policy rules',
        message: (error as Error).message
      });
    }
  }
}
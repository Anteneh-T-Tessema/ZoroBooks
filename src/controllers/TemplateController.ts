import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { TemplateService, CreateTemplateData, UpdateTemplateData, TemplateSearchFilters, PaginationOptions, TemplatePreviewData } from '../services/TemplateService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class TemplateController {
  private templateService: TemplateService;

  constructor(private em: EntityManager) {
    this.templateService = new TemplateService(em);
  }

  /**
   * Create a new invoice template
   * POST /api/templates
   */
  async createTemplate(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const templateData: CreateTemplateData = req.body;
      const template = await this.templateService.createTemplate(templateData);

      res.status(201).json({
        success: true,
        message: 'Template created successfully',
        data: template
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Template created', {
        templateId: template.id,
        templateName: template.name,
        organizationId: template.organization.id
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template creation error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to create template'
      });
    }
  }

  /**
   * Get template by ID
   * GET /api/templates/:id
   */
  async getTemplateById(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const template = await this.templateService.getTemplateById(id);
      
      if (!template) {
        res.status(404).json({
          success: false,
          message: 'Template not found'
        });
        return;
      }

      res.json({
        success: true,
        data: template
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Get template error', { error });
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve template'
      });
    }
  }

  /**
   * Get template by name
   * GET /api/templates/by-name/:organizationId/:name
   */
  async getTemplateByName(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId, name } = req.params;
      const template = await this.templateService.getTemplateByName(organizationId, name);
      
      if (!template) {
        res.status(404).json({
          success: false,
          message: 'Template not found'
        });
        return;
      }

      res.json({
        success: true,
        data: template
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Get template by name error', { error });
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve template'
      });
    }
  }

  /**
   * Update template
   * PUT /api/templates/:id
   */
  async updateTemplate(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const updateData: UpdateTemplateData = { ...req.body, id };
      
      const template = await this.templateService.updateTemplate(updateData);

      res.json({
        success: true,
        message: 'Template updated successfully',
        data: template
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Template updated', {
        templateId: template.id,
        templateName: template.name
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template update error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to update template'
      });
    }
  }

  /**
   * Delete template
   * DELETE /api/templates/:id
   */
  async deleteTemplate(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      await this.templateService.deleteTemplate(id);

      res.json({
        success: true,
        message: 'Template deleted successfully'
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Template deleted', {
        templateId: id
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template deletion error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to delete template'
      });
    }
  }

  /**
   * Search templates with pagination and filtering
   * GET /api/templates/search
   */
  async searchTemplates(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      // Extract filters from query parameters
      const filters: TemplateSearchFilters = {
        organizationId: String(req.query.organizationId),
        name: req.query.name ? String(req.query.name) : undefined,
        isDefault: req.query.isDefault ? req.query.isDefault === 'true' : undefined,
        layout: req.query.layout ? String(req.query.layout) : undefined,
        search: req.query.search ? String(req.query.search) : undefined
      };

      // Extract pagination options
      const pagination: PaginationOptions = {
        page: req.query.page ? Number(req.query.page) : 1,
        limit: req.query.limit ? Number(req.query.limit) : 20,
        sortBy: req.query.sortBy ? String(req.query.sortBy) : 'createdAt',
        sortOrder: req.query.sortOrder === 'ASC' ? 'ASC' : 'DESC'
      };

      const result = await this.templateService.searchTemplates(filters, pagination);

      res.json({
        success: true,
        data: result.data,
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages
        }
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template search error', { error });
      res.status(500).json({
        success: false,
        message: 'Failed to search templates'
      });
    }
  }

  /**
   * Get default template for organization
   * GET /api/templates/default/:organizationId
   */
  async getDefaultTemplate(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const template = await this.templateService.getDefaultTemplate(organizationId);
      
      if (!template) {
        res.status(404).json({
          success: false,
          message: 'No default template found'
        });
        return;
      }

      res.json({
        success: true,
        data: template
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Get default template error', { error });
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve default template'
      });
    }
  }

  /**
   * Set template as default
   * POST /api/templates/:id/set-default
   */
  async setAsDefault(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const template = await this.templateService.setAsDefault(id);

      res.json({
        success: true,
        message: 'Template set as default successfully',
        data: template
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Template set as default', {
        templateId: template.id,
        templateName: template.name
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Set default template error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to set template as default'
      });
    }
  }

  /**
   * Duplicate template
   * POST /api/templates/:id/duplicate
   */
  async duplicateTemplate(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const { newName } = req.body;
      
      const template = await this.templateService.duplicateTemplate(id, newName);

      res.status(201).json({
        success: true,
        message: 'Template duplicated successfully',
        data: template
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Template duplicated', {
        originalId: id,
        newId: template.id,
        newName: template.name
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template duplication error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to duplicate template'
      });
    }
  }

  /**
   * Generate template preview
   * POST /api/templates/:id/preview
   */
  async generatePreview(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const previewData: TemplatePreviewData | undefined = req.body.previewData;
      
      const html = await this.templateService.generatePreview(id, previewData);

      res.json({
        success: true,
        data: {
          html,
          templateId: id
        }
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template preview error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to generate preview'
      });
    }
  }

  /**
   * Create default templates for organization
   * POST /api/templates/create-defaults/:organizationId
   */
  async createDefaultTemplates(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const templates = await this.templateService.createDefaultTemplates(organizationId);

      res.status(201).json({
        success: true,
        message: 'Default templates created successfully',
        data: templates
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Default templates created', {
        organizationId,
        templateCount: templates.length
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Create default templates error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to create default templates'
      });
    }
  }

  /**
   * Get template statistics for organization
   * GET /api/templates/statistics/:organizationId
   */
  async getTemplateStatistics(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const statistics = await this.templateService.getTemplateStatistics(organizationId);

      res.json({
        success: true,
        data: statistics
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template statistics error', { error });
      res.status(500).json({
        success: false,
        message: 'Failed to get template statistics'
      });
    }
  }

  /**
   * Optimize template for better conversion
   * POST /api/templates/:id/optimize
   */
  async optimizeTemplate(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const result = await this.templateService.optimizeTemplate(id);

      res.status(201).json({
        success: true,
        message: 'Template optimized successfully',
        data: result
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Template optimized', {
        originalId: id,
        optimizedId: result.optimizedTemplate.id,
        expectedImprovement: result.expectedImprovement
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template optimization error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to optimize template'
      });
    }
  }

  /**
   * Analyze template accessibility
   * GET /api/templates/:id/accessibility
   */
  async analyzeAccessibility(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const analysis = await this.templateService.analyzeAccessibility(id);

      res.json({
        success: true,
        data: analysis
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template accessibility analysis error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to analyze template accessibility'
      });
    }
  }

  /**
   * Generate A/B test variations
   * POST /api/templates/:id/variations
   */
  async generateVariations(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { id } = req.params;
      const variations = await this.templateService.generateVariations(id);

      res.status(201).json({
        success: true,
        message: 'Template variations generated successfully',
        data: variations
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Template variations generated', {
        originalId: id,
        variationCount: variations.length
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template variations error', { error });
      res.status(400).json({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to generate template variations'
      });
    }
  }
}
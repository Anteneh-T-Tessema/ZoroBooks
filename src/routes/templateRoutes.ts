import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { TemplateController } from '../controllers/TemplateController';
import { body, param, query, validationResult } from 'express-validator';

export function createTemplateRoutes(em: EntityManager): Router {
  const router = Router();
  const templateController = new TemplateController(em);

  // Validation middleware
  const validateCreateTemplate = [
    body('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    body('name')
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Template name must be between 1 and 100 characters'),
    body('isDefault')
      .optional()
      .isBoolean()
      .withMessage('isDefault must be a boolean'),
    body('templateData')
      .isObject()
      .withMessage('Template data must be an object'),
    body('templateData.layout')
      .isIn(['standard', 'modern', 'minimal', 'professional'])
      .withMessage('Layout must be one of: standard, modern, minimal, professional'),
    body('templateData.colors')
      .isObject()
      .withMessage('Colors must be an object'),
    body('templateData.colors.primary')
      .matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)
      .withMessage('Primary color must be a valid hex color'),
    body('templateData.colors.text')
      .matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)
      .withMessage('Text color must be a valid hex color'),
    body('templateData.colors.background')
      .matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)
      .withMessage('Background color must be a valid hex color'),
    body('templateData.fonts')
      .isObject()
      .withMessage('Fonts must be an object'),
    body('templateData.fonts.header')
      .trim()
      .isLength({ min: 1 })
      .withMessage('Header font is required'),
    body('templateData.fonts.body')
      .trim()
      .isLength({ min: 1 })
      .withMessage('Body font is required'),
    body('templateData.fonts.size.header')
      .isInt({ min: 12, max: 72 })
      .withMessage('Header font size must be between 12 and 72'),
    body('templateData.fonts.size.body')
      .isInt({ min: 8, max: 24 })
      .withMessage('Body font size must be between 8 and 24'),
    body('templateData.fields')
      .isArray({ min: 1 })
      .withMessage('At least one template field is required'),
    body('templateData.showPaymentInstructions')
      .isBoolean()
      .withMessage('showPaymentInstructions must be a boolean'),
    body('templateData.showTermsAndConditions')
      .isBoolean()
      .withMessage('showTermsAndConditions must be a boolean')
  ];

  const validateUpdateTemplate = [
    param('id')
      .isUUID()
      .withMessage('Template ID must be a valid UUID'),
    body('name')
      .optional()
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Template name must be between 1 and 100 characters'),
    body('isDefault')
      .optional()
      .isBoolean()
      .withMessage('isDefault must be a boolean'),
    body('templateData')
      .optional()
      .isObject()
      .withMessage('Template data must be an object'),
    body('templateData.layout')
      .optional()
      .isIn(['standard', 'modern', 'minimal', 'professional'])
      .withMessage('Layout must be one of: standard, modern, minimal, professional'),
    body('templateData.colors.primary')
      .optional()
      .matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)
      .withMessage('Primary color must be a valid hex color'),
    body('templateData.colors.text')
      .optional()
      .matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)
      .withMessage('Text color must be a valid hex color'),
    body('templateData.colors.background')
      .optional()
      .matches(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)
      .withMessage('Background color must be a valid hex color')
  ];

  const validateSearchTemplates = [
    query('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    query('name')
      .optional()
      .trim()
      .isLength({ min: 1 })
      .withMessage('Name filter must not be empty'),
    query('isDefault')
      .optional()
      .isBoolean()
      .withMessage('isDefault filter must be a boolean'),
    query('layout')
      .optional()
      .isIn(['standard', 'modern', 'minimal', 'professional'])
      .withMessage('Layout filter must be one of: standard, modern, minimal, professional'),
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Page must be a positive integer'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100'),
    query('sortBy')
      .optional()
      .isIn(['name', 'isDefault', 'createdAt', 'updatedAt'])
      .withMessage('Invalid sort field'),
    query('sortOrder')
      .optional()
      .isIn(['ASC', 'DESC'])
      .withMessage('Sort order must be ASC or DESC')
  ];

  const validateUUIDParam = [
    param('id')
      .isUUID()
      .withMessage('ID must be a valid UUID')
  ];

  const validateOrganizationUUID = [
    param('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID')
  ];

  const validateTemplateNameParam = [
    param('organizationId')
      .isUUID()
      .withMessage('Organization ID must be a valid UUID'),
    param('name')
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('Template name must be between 1 and 100 characters')
  ];

  const validateDuplicateTemplate = [
    param('id')
      .isUUID()
      .withMessage('Template ID must be a valid UUID'),
    body('newName')
      .trim()
      .isLength({ min: 1, max: 100 })
      .withMessage('New template name must be between 1 and 100 characters')
  ];

  const validatePreviewData = [
    param('id')
      .isUUID()
      .withMessage('Template ID must be a valid UUID'),
    body('previewData')
      .optional()
      .isObject()
      .withMessage('Preview data must be an object')
  ];

  // Routes

  // Create template
  router.post(
    '/',
    validateCreateTemplate,
    (req: Request, res: Response) => templateController.createTemplate(req, res)
  );

  // Search templates (must be before /:id to avoid conflicts)
  router.get(
    '/search',
    validateSearchTemplates,
    (req: Request, res: Response) => templateController.searchTemplates(req, res)
  );

  // Get template statistics
  router.get(
    '/statistics/:organizationId',
    validateOrganizationUUID,
    (req: Request, res: Response) => templateController.getTemplateStatistics(req, res)
  );

  // Get default template for organization
  router.get(
    '/default/:organizationId',
    validateOrganizationUUID,
    (req: Request, res: Response) => templateController.getDefaultTemplate(req, res)
  );

  // Create default templates for organization
  router.post(
    '/create-defaults/:organizationId',
    validateOrganizationUUID,
    (req: Request, res: Response) => templateController.createDefaultTemplates(req, res)
  );

  // Get template by name
  router.get(
    '/by-name/:organizationId/:name',
    validateTemplateNameParam,
    (req: Request, res: Response) => templateController.getTemplateByName(req, res)
  );

  // Get template by ID
  router.get(
    '/:id',
    validateUUIDParam,
    (req: Request, res: Response) => templateController.getTemplateById(req, res)
  );

  // Update template
  router.put(
    '/:id',
    validateUpdateTemplate,
    (req: Request, res: Response) => templateController.updateTemplate(req, res)
  );

  // Delete template
  router.delete(
    '/:id',
    validateUUIDParam,
    (req: Request, res: Response) => templateController.deleteTemplate(req, res)
  );

  // Set template as default
  router.post(
    '/:id/set-default',
    validateUUIDParam,
    (req: Request, res: Response) => templateController.setAsDefault(req, res)
  );

  // Duplicate template
  router.post(
    '/:id/duplicate',
    validateDuplicateTemplate,
    (req: Request, res: Response) => templateController.duplicateTemplate(req, res)
  );

  // Generate template preview
  router.post(
    '/:id/preview',
    validatePreviewData,
    (req: Request, res: Response) => templateController.generatePreview(req, res)
  );

  // Optimize template
  router.post(
    '/:id/optimize',
    validateUUIDParam,
    (req: Request, res: Response) => templateController.optimizeTemplate(req, res)
  );

  // Analyze template accessibility
  router.get(
    '/:id/accessibility',
    validateUUIDParam,
    (req: Request, res: Response) => templateController.analyzeAccessibility(req, res)
  );

  // Generate template variations
  router.post(
    '/:id/variations',
    validateUUIDParam,
    (req: Request, res: Response) => templateController.generateVariations(req, res)
  );

  return router;
}
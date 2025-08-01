import { EntityManager, FilterQuery, FindOptions, wrap } from '@mikro-orm/core';
import { InvoiceTemplate, TemplateData, TemplateColors, TemplateFonts, TemplateField } from '../models/InvoiceTemplate';
import { Organization } from '../models/Organization';
import { v4 as uuidv4 } from 'uuid';

export interface CreateTemplateData {
  organizationId: string;
  name: string;
  isDefault?: boolean;
  templateData: TemplateData;
}

export interface UpdateTemplateData extends Partial<CreateTemplateData> {
  id: string;
}

export interface TemplateSearchFilters {
  organizationId: string;
  name?: string;
  isDefault?: boolean;
  layout?: string;
  search?: string;
}

export interface PaginationOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TemplatePreviewData {
  invoice: {
    number: string;
    date: string;
    dueDate: string;
    total: number;
    subtotal: number;
    tax: number;
    currency: string;
  };
  customer: {
    name: string;
    address: string;
    email: string;
    phone?: string;
  };
  company: {
    name: string;
    address: string;
    phone: string;
    email: string;
    website?: string;
    logo?: string;
  };
  lineItems: Array<{
    description: string;
    quantity: number;
    rate: number;
    amount: number;
    taxRate?: number;
  }>;
}

export class TemplateService {
  constructor(private em: EntityManager) {}

  /**
   * Create a new invoice template
   */
  async createTemplate(data: CreateTemplateData): Promise<InvoiceTemplate> {
    // Validate input data
    const validationErrors = this.validateTemplateData(data);
    if (validationErrors.length > 0) {
      throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
    }

    // Check if organization exists
    const organization = await this.em.findOne(Organization, { id: data.organizationId });
    if (!organization) {
      throw new Error('Organization not found');
    }

    // Check if template name already exists for this organization
    const existingTemplate = await this.em.findOne(InvoiceTemplate, {
      organization: data.organizationId,
      name: data.name
    });
    if (existingTemplate) {
      throw new Error('Template with this name already exists');
    }

    // If this is set as default, unset other default templates
    if (data.isDefault) {
      await this.unsetDefaultTemplates(data.organizationId);
    }

    // Create template entity
    const template = this.em.create(InvoiceTemplate, {
      id: uuidv4(),
      organization,
      name: data.name,
      isDefault: data.isDefault || false,
      templateData: data.templateData,
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await this.em.persistAndFlush(template);
    return template;
  }

  /**
   * Get template by ID
   */
  async getTemplateById(id: string): Promise<InvoiceTemplate | null> {
    return await this.em.findOne(InvoiceTemplate, { id }, {
      populate: ['organization']
    });
  }

  /**
   * Get template by name within organization
   */
  async getTemplateByName(organizationId: string, name: string): Promise<InvoiceTemplate | null> {
    return await this.em.findOne(InvoiceTemplate, {
      organization: organizationId,
      name
    }, {
      populate: ['organization']
    });
  }

  /**
   * Update template
   */
  async updateTemplate(data: UpdateTemplateData): Promise<InvoiceTemplate> {
    const template = await this.em.findOne(InvoiceTemplate, { id: data.id }, {
      populate: ['organization']
    });
    
    if (!template) {
      throw new Error('Template not found');
    }

    // Validate update data
    const validationErrors = this.validateTemplateData(data, true);
    if (validationErrors.length > 0) {
      throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
    }

    // Check if new name conflicts with existing templates
    if (data.name && data.name !== template.name) {
      const existingTemplate = await this.em.findOne(InvoiceTemplate, {
        organization: template.organization.id,
        name: data.name,
        id: { $ne: template.id }
      });
      if (existingTemplate) {
        throw new Error('Template with this name already exists');
      }
    }

    // If setting as default, unset other default templates
    if (data.isDefault && !template.isDefault) {
      await this.unsetDefaultTemplates(template.organization.id);
    }

    // Update template properties
    const { id, organizationId, ...updateData } = data;
    wrap(template).assign({
      ...updateData,
      updatedAt: new Date()
    });

    await this.em.persistAndFlush(template);
    return template;
  }

  /**
   * Delete template
   */
  async deleteTemplate(id: string): Promise<void> {
    const template = await this.em.findOne(InvoiceTemplate, { id }, {
      populate: ['invoices']
    });
    
    if (!template) {
      throw new Error('Template not found');
    }

    // Check if template is being used by invoices
    if (template.invoices.length > 0) {
      throw new Error('Cannot delete template that is being used by invoices');
    }

    await this.em.removeAndFlush(template);
  }

  /**
   * Search templates with pagination and filtering
   */
  async searchTemplates(
    filters: TemplateSearchFilters,
    pagination: PaginationOptions = {}
  ): Promise<PaginatedResult<InvoiceTemplate>> {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'DESC'
    } = pagination;

    const offset = (page - 1) * limit;

    // Build filter query
    const where: FilterQuery<InvoiceTemplate> = {
      organization: filters.organizationId
    };

    if (filters.name) {
      where.name = { $ilike: `%${filters.name}%` };
    }

    if (filters.isDefault !== undefined) {
      where.isDefault = filters.isDefault;
    }

    if (filters.layout) {
      where.templateData = { layout: filters.layout };
    }

    // Text search across name
    if (filters.search) {
      where.name = { $ilike: `%${filters.search}%` };
    }

    // Execute query with pagination
    const [templates, total] = await this.em.findAndCount(InvoiceTemplate, where, {
      limit,
      offset,
      orderBy: { [sortBy]: sortOrder.toLowerCase() as 'asc' | 'desc' },
      populate: ['organization']
    });

    return {
      data: templates,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * Get default template for organization
   */
  async getDefaultTemplate(organizationId: string): Promise<InvoiceTemplate | null> {
    return await this.em.findOne(InvoiceTemplate, {
      organization: organizationId,
      isDefault: true
    }, {
      populate: ['organization']
    });
  }

  /**
   * Set template as default
   */
  async setAsDefault(id: string): Promise<InvoiceTemplate> {
    const template = await this.em.findOne(InvoiceTemplate, { id }, {
      populate: ['organization']
    });
    
    if (!template) {
      throw new Error('Template not found');
    }

    // Unset other default templates
    await this.unsetDefaultTemplates(template.organization.id);

    // Set this template as default
    template.isDefault = true;
    template.updatedAt = new Date();

    await this.em.persistAndFlush(template);
    return template;
  }

  /**
   * Duplicate template
   */
  async duplicateTemplate(id: string, newName: string): Promise<InvoiceTemplate> {
    const originalTemplate = await this.em.findOne(InvoiceTemplate, { id }, {
      populate: ['organization']
    });
    
    if (!originalTemplate) {
      throw new Error('Template not found');
    }

    // Check if new name already exists
    const existingTemplate = await this.em.findOne(InvoiceTemplate, {
      organization: originalTemplate.organization.id,
      name: newName
    });
    if (existingTemplate) {
      throw new Error('Template with this name already exists');
    }

    // Create duplicate
    const duplicateData: CreateTemplateData = {
      organizationId: originalTemplate.organization.id,
      name: newName,
      isDefault: false, // Duplicates are never default
      templateData: JSON.parse(JSON.stringify(originalTemplate.templateData)) // Deep copy
    };

    return await this.createTemplate(duplicateData);
  }

  /**
   * Generate template preview HTML
   */
  async generatePreview(id: string, previewData?: TemplatePreviewData): Promise<string> {
    const template = await this.em.findOne(InvoiceTemplate, { id });
    
    if (!template) {
      throw new Error('Template not found');
    }

    const data = previewData || this.getDefaultPreviewData();
    return await template.generatePreview(data);
  }

  /**
   * Create default templates for organization
   */
  async createDefaultTemplates(organizationId: string): Promise<InvoiceTemplate[]> {
    const organization = await this.em.findOne(Organization, { id: organizationId });
    if (!organization) {
      throw new Error('Organization not found');
    }

    const defaultTemplates = this.getDefaultTemplateConfigs();
    const createdTemplates: InvoiceTemplate[] = [];

    for (let i = 0; i < defaultTemplates.length; i++) {
      const templateConfig = defaultTemplates[i];
      
      try {
        const template = await this.createTemplate({
          organizationId,
          name: templateConfig.name,
          isDefault: i === 0, // First template is default
          templateData: templateConfig.templateData
        });
        createdTemplates.push(template);
      } catch (error) {
        // Skip if template already exists
        console.warn(`Template ${templateConfig.name} already exists for organization ${organizationId}`);
      }
    }

    return createdTemplates;
  }

  /**
   * Get template statistics for organization
   */
  async getTemplateStatistics(organizationId: string): Promise<{
    totalTemplates: number;
    defaultTemplate: string | null;
    mostUsedTemplate: string | null;
    templateUsage: Array<{ templateName: string; usageCount: number }>;
    layoutDistribution: Record<string, number>;
  }> {
    const templates = await this.em.find(InvoiceTemplate, 
      { organization: organizationId },
      { populate: ['invoices'] }
    );

    const totalTemplates = templates.length;
    const defaultTemplate = templates.find(t => t.isDefault)?.name || null;

    // Calculate template usage
    const templateUsage = templates.map(template => ({
      templateName: template.name,
      usageCount: template.invoices.length
    })).sort((a, b) => b.usageCount - a.usageCount);

    const mostUsedTemplate = templateUsage.length > 0 ? templateUsage[0].templateName : null;

    // Calculate layout distribution
    const layoutDistribution: Record<string, number> = {};
    templates.forEach(template => {
      const layout = template.templateData.layout;
      layoutDistribution[layout] = (layoutDistribution[layout] || 0) + 1;
    });

    return {
      totalTemplates,
      defaultTemplate,
      mostUsedTemplate,
      templateUsage,
      layoutDistribution
    };
  }

  /**
   * Optimize template for better conversion
   */
  async optimizeTemplate(id: string): Promise<{
    recommendations: string[];
    optimizedTemplate: InvoiceTemplate;
    expectedImprovement: number;
  }> {
    const template = await this.em.findOne(InvoiceTemplate, { id });
    
    if (!template) {
      throw new Error('Template not found');
    }

    const optimization = await template.optimizeForConversion();
    
    // Create optimized template
    const optimizedTemplate = this.em.create(InvoiceTemplate, {
      ...template,
      id: uuidv4(),
      name: `${template.name} (Optimized)`,
      isDefault: false,
      templateData: { ...template.templateData, ...optimization.optimizedTemplate },
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await this.em.persistAndFlush(optimizedTemplate);

    return {
      recommendations: optimization.recommendations,
      optimizedTemplate,
      expectedImprovement: optimization.expectedImprovement
    };
  }

  /**
   * Analyze template accessibility
   */
  async analyzeAccessibility(id: string): Promise<{
    score: number;
    issues: string[];
    fixes: string[];
  }> {
    const template = await this.em.findOne(InvoiceTemplate, { id });
    
    if (!template) {
      throw new Error('Template not found');
    }

    return await template.analyzeAccessibility();
  }

  /**
   * Generate A/B test variations
   */
  async generateVariations(id: string): Promise<InvoiceTemplate[]> {
    const template = await this.em.findOne(InvoiceTemplate, { id }, {
      populate: ['organization']
    });
    
    if (!template) {
      throw new Error('Template not found');
    }

    const variations = await template.generateVariations();
    const createdVariations: InvoiceTemplate[] = [];

    for (let i = 0; i < variations.length; i++) {
      const variationData = variations[i];
      
      const variation = this.em.create(InvoiceTemplate, {
        id: uuidv4(),
        organization: template.organization,
        name: `${template.name} (Variation ${i + 1})`,
        isDefault: false,
        templateData: variationData,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      createdVariations.push(variation);
    }

    await this.em.persistAndFlush(createdVariations);
    return createdVariations;
  }

  /**
   * Private helper methods
   */

  private async unsetDefaultTemplates(organizationId: string): Promise<void> {
    const defaultTemplates = await this.em.find(InvoiceTemplate, {
      organization: organizationId,
      isDefault: true
    });

    defaultTemplates.forEach(template => {
      template.isDefault = false;
      template.updatedAt = new Date();
    });

    if (defaultTemplates.length > 0) {
      await this.em.persistAndFlush(defaultTemplates);
    }
  }

  private validateTemplateData(data: CreateTemplateData | UpdateTemplateData, isUpdate = false): string[] {
    const errors: string[] = [];

    // Required fields for creation
    if (!isUpdate) {
      if (!data.organizationId) {
        errors.push('Organization ID is required');
      }
      if (!data.name || data.name.trim().length === 0) {
        errors.push('Template name is required');
      }
      if (!data.templateData) {
        errors.push('Template data is required');
      }
    }

    // Template name validation
    if (data.name && (data.name.trim().length < 1 || data.name.trim().length > 100)) {
      errors.push('Template name must be between 1 and 100 characters');
    }

    // Template data validation
    if (data.templateData) {
      const templateErrors = this.validateTemplateDataStructure(data.templateData);
      errors.push(...templateErrors);
    }

    return errors;
  }

  private validateTemplateDataStructure(templateData: TemplateData): string[] {
    const errors: string[] = [];

    // Layout validation
    const validLayouts = ['standard', 'modern', 'minimal', 'professional'];
    if (!validLayouts.includes(templateData.layout)) {
      errors.push('Invalid template layout');
    }

    // Colors validation
    if (!templateData.colors.primary || !this.isValidColor(templateData.colors.primary)) {
      errors.push('Valid primary color is required');
    }
    if (!templateData.colors.text || !this.isValidColor(templateData.colors.text)) {
      errors.push('Valid text color is required');
    }
    if (!templateData.colors.background || !this.isValidColor(templateData.colors.background)) {
      errors.push('Valid background color is required');
    }

    // Fonts validation
    if (!templateData.fonts.header || templateData.fonts.header.trim().length === 0) {
      errors.push('Header font is required');
    }
    if (!templateData.fonts.body || templateData.fonts.body.trim().length === 0) {
      errors.push('Body font is required');
    }

    // Font sizes validation
    if (templateData.fonts.size.header < 12 || templateData.fonts.size.header > 72) {
      errors.push('Header font size must be between 12 and 72');
    }
    if (templateData.fonts.size.body < 8 || templateData.fonts.size.body > 24) {
      errors.push('Body font size must be between 8 and 24');
    }

    // Fields validation
    if (!templateData.fields || templateData.fields.length === 0) {
      errors.push('At least one template field is required');
    }

    return errors;
  }

  private isValidColor(color: string): boolean {
    // Simple hex color validation
    return /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/.test(color);
  }

  private getDefaultPreviewData(): TemplatePreviewData {
    return {
      invoice: {
        number: 'INV-2024-001',
        date: new Date().toLocaleDateString(),
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString(),
        total: 1250.00,
        subtotal: 1000.00,
        tax: 250.00,
        currency: 'USD'
      },
      customer: {
        name: 'Sample Customer Inc.',
        address: '123 Business St\nSample City, ST 12345',
        email: 'customer@example.com',
        phone: '(555) 123-4567'
      },
      company: {
        name: 'Your Company Name',
        address: '456 Company Ave\nYour City, ST 67890',
        phone: '(555) 123-4567',
        email: 'info@yourcompany.com',
        website: 'www.yourcompany.com'
      },
      lineItems: [
        { description: 'Professional Services', quantity: 10, rate: 75.00, amount: 750.00, taxRate: 0.25 },
        { description: 'Consulting Hours', quantity: 5, rate: 50.00, amount: 250.00, taxRate: 0.25 }
      ]
    };
  }

  private getDefaultTemplateConfigs(): Array<{ name: string; templateData: TemplateData }> {
    const defaultColors: TemplateColors = {
      primary: '#2563eb',
      secondary: '#1e40af',
      text: '#1f2937',
      background: '#ffffff',
      accent: '#3b82f6'
    };

    const defaultFonts: TemplateFonts = {
      header: 'Arial, sans-serif',
      body: 'Arial, sans-serif',
      size: {
        header: 24,
        body: 12,
        small: 10
      }
    };

    const defaultFields: TemplateField[] = [
      {
        name: 'companyName',
        label: 'Company Name',
        type: 'text',
        required: true,
        position: { x: 0, y: 0 },
        size: { width: 300, height: 30 }
      },
      {
        name: 'invoiceNumber',
        label: 'Invoice Number',
        type: 'text',
        required: true,
        position: { x: 400, y: 0 },
        size: { width: 200, height: 30 }
      },
      {
        name: 'customerName',
        label: 'Customer Name',
        type: 'text',
        required: true,
        position: { x: 0, y: 100 },
        size: { width: 300, height: 30 }
      },
      {
        name: 'total',
        label: 'Total Amount',
        type: 'currency',
        required: true,
        position: { x: 400, y: 400 },
        size: { width: 200, height: 30 }
      }
    ];

    return [
      {
        name: 'Professional Standard',
        templateData: {
          layout: 'professional',
          colors: defaultColors,
          fonts: defaultFonts,
          fields: defaultFields,
          showPaymentInstructions: true,
          showTermsAndConditions: true,
          footerText: 'Thank you for your business!'
        }
      },
      {
        name: 'Modern Clean',
        templateData: {
          layout: 'modern',
          colors: {
            ...defaultColors,
            primary: '#059669',
            secondary: '#047857',
            accent: '#10b981'
          },
          fonts: {
            ...defaultFonts,
            header: 'Helvetica, sans-serif',
            body: 'Helvetica, sans-serif'
          },
          fields: defaultFields,
          showPaymentInstructions: true,
          showTermsAndConditions: false
        }
      },
      {
        name: 'Minimal Simple',
        templateData: {
          layout: 'minimal',
          colors: {
            ...defaultColors,
            primary: '#374151',
            secondary: '#1f2937',
            accent: '#6b7280'
          },
          fonts: defaultFonts,
          fields: defaultFields,
          showPaymentInstructions: false,
          showTermsAndConditions: false
        }
      }
    ];
  }
}
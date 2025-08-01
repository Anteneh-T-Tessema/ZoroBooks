import request from 'supertest';
import express from 'express';
import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { createTemplateRoutes } from '../routes/templateRoutes';
import { Organization } from '../models/Organization';
import { InvoiceTemplate } from '../models/InvoiceTemplate';
import { errorHandler } from '../middleware/errorHandler';
import { v4 as uuidv4 } from 'uuid';

describe('Template API Endpoints', () => {
  let app: express.Application;
  let orm: MikroORM;
  let testOrganization: Organization;

  beforeAll(async () => {
    orm = await MikroORM.init(config);
    
    // Create Express app
    app = express();
    app.use(express.json());
    
    // Create test organization
    const em = orm.em.fork();
    testOrganization = em.create(Organization, {
      id: uuidv4(),
      name: 'Test Organization for Templates',
      created_at: new Date(),
      updated_at: new Date()
    });
    await em.persistAndFlush(testOrganization);
    
    // Setup routes
    app.use('/api/templates', createTemplateRoutes(orm.em.fork()));
    app.use(errorHandler);
  });

  afterAll(async () => {
    // Clean up test data
    const em = orm.em.fork();
    const templates = await em.find(InvoiceTemplate, { organization: testOrganization.id });
    if (templates.length > 0) {
      await em.removeAndFlush(templates);
    }
    
    const org = await em.findOne(Organization, { id: testOrganization.id });
    if (org) {
      await em.removeAndFlush(org);
    }
    
    await orm.close();
  });

  beforeEach(async () => {
    // Clean up templates before each test
    const em = orm.em.fork();
    const existingTemplates = await em.find(InvoiceTemplate, { organization: testOrganization.id });
    if (existingTemplates.length > 0) {
      await em.removeAndFlush(existingTemplates);
    }
  });

  describe('POST /api/templates', () => {
    const validTemplateData = {
      organizationId: '',
      name: 'Test Template',
      isDefault: false,
      templateData: {
        layout: 'professional',
        colors: {
          primary: '#2563eb',
          secondary: '#1e40af',
          text: '#1f2937',
          background: '#ffffff',
          accent: '#3b82f6'
        },
        fonts: {
          header: 'Arial, sans-serif',
          body: 'Arial, sans-serif',
          size: {
            header: 24,
            body: 12,
            small: 10
          }
        },
        fields: [
          {
            name: 'companyName',
            label: 'Company Name',
            type: 'text',
            required: true,
            position: { x: 0, y: 0 },
            size: { width: 300, height: 30 }
          }
        ],
        showPaymentInstructions: true,
        showTermsAndConditions: true,
        footerText: 'Thank you for your business!'
      }
    };

    beforeEach(() => {
      validTemplateData.organizationId = testOrganization.id;
    });

    it('should create a template with valid data', async () => {
      const response = await request(app)
        .post('/api/templates')
        .send(validTemplateData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Template created successfully');
      expect(response.body.data).toBeDefined();
      expect(response.body.data.name).toBe(validTemplateData.name);
      expect(response.body.data.templateData.layout).toBe('professional');
    });

    it('should return 400 for invalid data', async () => {
      const invalidData = {
        ...validTemplateData,
        name: '', // Empty name
        templateData: {
          ...validTemplateData.templateData,
          colors: {
            ...validTemplateData.templateData.colors,
            primary: 'invalid-color' // Invalid color
          }
        }
      };

      const response = await request(app)
        .post('/api/templates')
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
      expect(response.body.errors).toBeDefined();
      expect(response.body.errors.length).toBeGreaterThan(0);
    });

    it('should return 400 for missing required fields', async () => {
      const incompleteData = {
        organizationId: testOrganization.id,
        name: 'Test Template'
        // Missing templateData
      };

      const response = await request(app)
        .post('/api/templates')
        .send(incompleteData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toBeDefined();
    });

    it('should return 400 for duplicate template name', async () => {
      // Create first template
      await request(app)
        .post('/api/templates')
        .send(validTemplateData)
        .expect(201);

      // Try to create second template with same name
      const response = await request(app)
        .post('/api/templates')
        .send(validTemplateData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('already exists');
    });
  });

  describe('GET /api/templates/:id', () => {
    let testTemplate: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/templates')
        .send({
          organizationId: testOrganization.id,
          name: 'Test Template',
          templateData: {
            layout: 'standard',
            colors: {
              primary: '#2563eb',
              secondary: '#1e40af',
              text: '#1f2937',
              background: '#ffffff',
              accent: '#3b82f6'
            },
            fonts: {
              header: 'Arial, sans-serif',
              body: 'Arial, sans-serif',
              size: { header: 24, body: 12, small: 10 }
            },
            fields: [{
              name: 'test',
              label: 'Test',
              type: 'text',
              required: true,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 30 }
            }],
            showPaymentInstructions: true,
            showTermsAndConditions: false
          }
        });
      testTemplate = response.body.data;
    });

    it('should return template by ID', async () => {
      const response = await request(app)
        .get(`/api/templates/${testTemplate.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.id).toBe(testTemplate.id);
      expect(response.body.data.name).toBe(testTemplate.name);
    });

    it('should return 404 for non-existent template', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .get(`/api/templates/${nonExistentId}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Template not found');
    });

    it('should return 400 for invalid UUID', async () => {
      const response = await request(app)
        .get('/api/templates/invalid-uuid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/templates/by-name/:organizationId/:name', () => {
    let testTemplate: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/templates')
        .send({
          organizationId: testOrganization.id,
          name: 'Named Template',
          templateData: {
            layout: 'modern',
            colors: {
              primary: '#059669',
              secondary: '#047857',
              text: '#1f2937',
              background: '#ffffff',
              accent: '#10b981'
            },
            fonts: {
              header: 'Helvetica, sans-serif',
              body: 'Helvetica, sans-serif',
              size: { header: 24, body: 12, small: 10 }
            },
            fields: [{
              name: 'test',
              label: 'Test',
              type: 'text',
              required: true,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 30 }
            }],
            showPaymentInstructions: true,
            showTermsAndConditions: false
          }
        });
      testTemplate = response.body.data;
    });

    it('should return template by name', async () => {
      const response = await request(app)
        .get(`/api/templates/by-name/${testOrganization.id}/Named Template`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.name).toBe('Named Template');
    });

    it('should return 404 for non-existent template name', async () => {
      const response = await request(app)
        .get(`/api/templates/by-name/${testOrganization.id}/Non Existent`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Template not found');
    });
  });

  describe('PUT /api/templates/:id', () => {
    let testTemplate: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/templates')
        .send({
          organizationId: testOrganization.id,
          name: 'Update Template',
          templateData: {
            layout: 'minimal',
            colors: {
              primary: '#374151',
              secondary: '#1f2937',
              text: '#1f2937',
              background: '#ffffff',
              accent: '#6b7280'
            },
            fonts: {
              header: 'Arial, sans-serif',
              body: 'Arial, sans-serif',
              size: { header: 24, body: 12, small: 10 }
            },
            fields: [{
              name: 'test',
              label: 'Test',
              type: 'text',
              required: true,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 30 }
            }],
            showPaymentInstructions: false,
            showTermsAndConditions: false
          }
        });
      testTemplate = response.body.data;
    });

    it('should update template data', async () => {
      const updateData = {
        name: 'Updated Template Name',
        templateData: {
          ...testTemplate.templateData,
          layout: 'professional',
          showPaymentInstructions: true
        }
      };

      const response = await request(app)
        .put(`/api/templates/${testTemplate.id}`)
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Template updated successfully');
      expect(response.body.data.name).toBe(updateData.name);
      expect(response.body.data.templateData.layout).toBe('professional');
      expect(response.body.data.templateData.showPaymentInstructions).toBe(true);
    });

    it('should return 400 for invalid update data', async () => {
      const invalidData = {
        name: '', // Empty name
        templateData: {
          layout: 'invalid-layout'
        }
      };

      const response = await request(app)
        .put(`/api/templates/${testTemplate.id}`)
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 400 for non-existent template', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .put(`/api/templates/${nonExistentId}`)
        .send({ name: 'Updated Name' })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('DELETE /api/templates/:id', () => {
    let testTemplate: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/templates')
        .send({
          organizationId: testOrganization.id,
          name: 'Delete Template',
          templateData: {
            layout: 'standard',
            colors: {
              primary: '#2563eb',
              secondary: '#1e40af',
              text: '#1f2937',
              background: '#ffffff',
              accent: '#3b82f6'
            },
            fonts: {
              header: 'Arial, sans-serif',
              body: 'Arial, sans-serif',
              size: { header: 24, body: 12, small: 10 }
            },
            fields: [{
              name: 'test',
              label: 'Test',
              type: 'text',
              required: true,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 30 }
            }],
            showPaymentInstructions: true,
            showTermsAndConditions: false
          }
        });
      testTemplate = response.body.data;
    });

    it('should delete template', async () => {
      const response = await request(app)
        .delete(`/api/templates/${testTemplate.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Template deleted successfully');

      // Verify template is deleted
      await request(app)
        .get(`/api/templates/${testTemplate.id}`)
        .expect(404);
    });

    it('should return 400 for non-existent template', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .delete(`/api/templates/${nonExistentId}`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('GET /api/templates/search', () => {
    beforeEach(async () => {
      // Create test templates
      const templates = [
        {
          organizationId: testOrganization.id,
          name: 'Professional Template',
          isDefault: true,
          templateData: {
            layout: 'professional',
            colors: {
              primary: '#2563eb',
              secondary: '#1e40af',
              text: '#1f2937',
              background: '#ffffff',
              accent: '#3b82f6'
            },
            fonts: {
              header: 'Arial, sans-serif',
              body: 'Arial, sans-serif',
              size: { header: 24, body: 12, small: 10 }
            },
            fields: [{
              name: 'test',
              label: 'Test',
              type: 'text',
              required: true,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 30 }
            }],
            showPaymentInstructions: true,
            showTermsAndConditions: true
          }
        },
        {
          organizationId: testOrganization.id,
          name: 'Modern Template',
          isDefault: false,
          templateData: {
            layout: 'modern',
            colors: {
              primary: '#059669',
              secondary: '#047857',
              text: '#1f2937',
              background: '#ffffff',
              accent: '#10b981'
            },
            fonts: {
              header: 'Helvetica, sans-serif',
              body: 'Helvetica, sans-serif',
              size: { header: 24, body: 12, small: 10 }
            },
            fields: [{
              name: 'test',
              label: 'Test',
              type: 'text',
              required: true,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 30 }
            }],
            showPaymentInstructions: true,
            showTermsAndConditions: false
          }
        }
      ];

      for (const template of templates) {
        await request(app)
          .post('/api/templates')
          .send(template);
      }
    });

    it('should return paginated search results', async () => {
      const response = await request(app)
        .get('/api/templates/search')
        .query({
          organizationId: testOrganization.id,
          page: 1,
          limit: 10
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.pagination).toBeDefined();
      expect(response.body.pagination.page).toBe(1);
      expect(response.body.pagination.limit).toBe(10);
      expect(response.body.pagination.total).toBeGreaterThan(0);
    });

    it('should search by name', async () => {
      const response = await request(app)
        .get('/api/templates/search')
        .query({
          organizationId: testOrganization.id,
          search: 'Professional'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data.some((t: any) => t.name.includes('Professional'))).toBe(true);
    });

    it('should filter by layout', async () => {
      const response = await request(app)
        .get('/api/templates/search')
        .query({
          organizationId: testOrganization.id,
          layout: 'modern'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data.every((t: any) => t.templateData.layout === 'modern')).toBe(true);
    });

    it('should filter by default status', async () => {
      const response = await request(app)
        .get('/api/templates/search')
        .query({
          organizationId: testOrganization.id,
          isDefault: true
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data.every((t: any) => t.isDefault === true)).toBe(true);
    });

    it('should return 400 for missing organizationId', async () => {
      const response = await request(app)
        .get('/api/templates/search')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('POST /api/templates/:id/duplicate', () => {
    let testTemplate: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/templates')
        .send({
          organizationId: testOrganization.id,
          name: 'Original Template',
          templateData: {
            layout: 'professional',
            colors: {
              primary: '#2563eb',
              secondary: '#1e40af',
              text: '#1f2937',
              background: '#ffffff',
              accent: '#3b82f6'
            },
            fonts: {
              header: 'Arial, sans-serif',
              body: 'Arial, sans-serif',
              size: { header: 24, body: 12, small: 10 }
            },
            fields: [{
              name: 'test',
              label: 'Test',
              type: 'text',
              required: true,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 30 }
            }],
            showPaymentInstructions: true,
            showTermsAndConditions: true
          }
        });
      testTemplate = response.body.data;
    });

    it('should duplicate template successfully', async () => {
      const response = await request(app)
        .post(`/api/templates/${testTemplate.id}/duplicate`)
        .send({
          newName: 'Duplicated Template'
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Template duplicated successfully');
      expect(response.body.data.name).toBe('Duplicated Template');
      expect(response.body.data.isDefault).toBe(false);
      expect(response.body.data.templateData.layout).toBe(testTemplate.templateData.layout);
    });

    it('should return 400 for duplicate name', async () => {
      const response = await request(app)
        .post(`/api/templates/${testTemplate.id}/duplicate`)
        .send({
          newName: 'Original Template' // Same as original
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('already exists');
    });
  });

  describe('POST /api/templates/:id/preview', () => {
    let testTemplate: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/templates')
        .send({
          organizationId: testOrganization.id,
          name: 'Preview Template',
          templateData: {
            layout: 'professional',
            colors: {
              primary: '#2563eb',
              secondary: '#1e40af',
              text: '#1f2937',
              background: '#ffffff',
              accent: '#3b82f6'
            },
            fonts: {
              header: 'Arial, sans-serif',
              body: 'Arial, sans-serif',
              size: { header: 24, body: 12, small: 10 }
            },
            fields: [{
              name: 'test',
              label: 'Test',
              type: 'text',
              required: true,
              position: { x: 0, y: 0 },
              size: { width: 100, height: 30 }
            }],
            showPaymentInstructions: true,
            showTermsAndConditions: true
          }
        });
      testTemplate = response.body.data;
    });

    it('should generate template preview', async () => {
      const response = await request(app)
        .post(`/api/templates/${testTemplate.id}/preview`)
        .send({})
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.html).toBeDefined();
      expect(response.body.data.html).toContain('<!DOCTYPE html>');
      expect(response.body.data.templateId).toBe(testTemplate.id);
    });

    it('should generate preview with custom data', async () => {
      const customData = {
        previewData: {
          invoice: {
            number: 'CUSTOM-001',
            date: '2024-01-01',
            dueDate: '2024-01-31',
            total: 500.00,
            subtotal: 400.00,
            tax: 100.00,
            currency: 'USD'
          },
          customer: {
            name: 'Custom Customer',
            address: '123 Custom St',
            email: 'custom@example.com'
          },
          company: {
            name: 'Custom Company',
            address: '456 Company Ave',
            phone: '555-0123',
            email: 'info@custom.com'
          },
          lineItems: [
            { description: 'Custom Service', quantity: 1, rate: 400.00, amount: 400.00 }
          ]
        }
      };

      const response = await request(app)
        .post(`/api/templates/${testTemplate.id}/preview`)
        .send(customData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.html).toContain('CUSTOM-001');
      expect(response.body.data.html).toContain('Custom Customer');
    });
  });

  describe('GET /api/templates/statistics/:organizationId', () => {
    beforeEach(async () => {
      // Create test templates with different layouts
      const templates = [
        {
          organizationId: testOrganization.id,
          name: 'Stats Template 1',
          isDefault: true,
          templateData: {
            layout: 'professional',
            colors: { primary: '#2563eb', secondary: '#1e40af', text: '#1f2937', background: '#ffffff', accent: '#3b82f6' },
            fonts: { header: 'Arial, sans-serif', body: 'Arial, sans-serif', size: { header: 24, body: 12, small: 10 } },
            fields: [{ name: 'test', label: 'Test', type: 'text', required: true, position: { x: 0, y: 0 }, size: { width: 100, height: 30 } }],
            showPaymentInstructions: true,
            showTermsAndConditions: true
          }
        },
        {
          organizationId: testOrganization.id,
          name: 'Stats Template 2',
          isDefault: false,
          templateData: {
            layout: 'modern',
            colors: { primary: '#059669', secondary: '#047857', text: '#1f2937', background: '#ffffff', accent: '#10b981' },
            fonts: { header: 'Helvetica, sans-serif', body: 'Helvetica, sans-serif', size: { header: 24, body: 12, small: 10 } },
            fields: [{ name: 'test', label: 'Test', type: 'text', required: true, position: { x: 0, y: 0 }, size: { width: 100, height: 30 } }],
            showPaymentInstructions: true,
            showTermsAndConditions: false
          }
        }
      ];

      for (const template of templates) {
        await request(app)
          .post('/api/templates')
          .send(template);
      }
    });

    it('should return template statistics', async () => {
      const response = await request(app)
        .get(`/api/templates/statistics/${testOrganization.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.totalTemplates).toBeDefined();
      expect(response.body.data.defaultTemplate).toBeDefined();
      expect(response.body.data.templateUsage).toBeDefined();
      expect(response.body.data.layoutDistribution).toBeDefined();
      expect(Array.isArray(response.body.data.templateUsage)).toBe(true);
    });

    it('should return 400 for invalid organization ID', async () => {
      const response = await request(app)
        .get('/api/templates/statistics/invalid-uuid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });
});
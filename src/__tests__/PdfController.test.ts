import request from 'supertest';
import express from 'express';
import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { createPdfRoutes } from '../routes/pdfRoutes';
import { createInvoiceRoutes } from '../routes/invoiceRoutes';
import { createTemplateRoutes } from '../routes/templateRoutes';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { Invoice } from '../models/Invoice';
import { InvoiceTemplate } from '../models/InvoiceTemplate';
import { errorHandler } from '../middleware/errorHandler';
import { v4 as uuidv4 } from 'uuid';

describe('PDF Generation API Endpoints', () => {
  let app: express.Application;
  let orm: MikroORM;
  let testOrganization: Organization;
  let testCustomer: Customer;
  let testInvoice: Invoice;
  let testTemplate: InvoiceTemplate;

  beforeAll(async () => {
    orm = await MikroORM.init(config);
    
    // Create Express app
    app = express();
    app.use(express.json());
    
    // Setup routes
    app.use('/api/pdf', createPdfRoutes(orm.em.fork()));
    app.use('/api/invoices', createInvoiceRoutes(orm.em.fork()));
    app.use('/api/templates', createTemplateRoutes(orm.em.fork()));
    app.use(errorHandler);

    // Create test data
    await createTestData();
  });

  afterAll(async () => {
    // Clean up test data
    await cleanupTestData();
    await orm.close();
  });

  async function createTestData() {
    const em = orm.em.fork();

    // Create test organization
    testOrganization = em.create(Organization, {
      id: uuidv4(),
      name: 'Test PDF Organization',
      created_at: new Date(),
      updated_at: new Date()
    });

    // Create test customer
    testCustomer = em.create(Customer, {
      organization: testOrganization,
      customerNumber: 'PDF-CUST-001',
      contactName: 'PDF Test Customer',
      email: 'pdf-test@example.com',
      billingAddress: {
        street1: '123 PDF Test St',
        city: 'PDF City',
        state: 'PC',
        postalCode: '12345',
        country: 'US'
      }
    });

    // Create test template
    testTemplate = em.create(InvoiceTemplate, {
      organization: testOrganization,
      name: 'PDF Test Template',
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
          size: {
            header: 24,
            body: 12,
            small: 10
          }
        },
        fields: [{
          name: 'companyName',
          label: 'Company Name',
          type: 'text',
          required: true,
          position: { x: 0, y: 0 },
          size: { width: 300, height: 30 }
        }],
        showPaymentInstructions: true,
        showTermsAndConditions: true,
        footerText: 'Thank you for your business!'
      }
    });

    // Create test invoice
    testInvoice = em.create(Invoice, {
      organization: testOrganization,
      customer: testCustomer,
      template: testTemplate,
      invoiceNumber: 'PDF-INV-001',
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      subtotal: 1000,
      taxAmount: 100,
      total: 1100,
      currency: 'USD',
      paymentTerms: 'Net 30'
    });

    await em.persistAndFlush([testOrganization, testCustomer, testTemplate, testInvoice]);
  }

  async function cleanupTestData() {
    const em = orm.em.fork();
    
    // Clean up in reverse order of dependencies
    const invoices = await em.find(Invoice, { organization: testOrganization.id });
    if (invoices.length > 0) {
      await em.removeAndFlush(invoices);
    }

    const templates = await em.find(InvoiceTemplate, { organization: testOrganization.id });
    if (templates.length > 0) {
      await em.removeAndFlush(templates);
    }

    const customers = await em.find(Customer, { organization: testOrganization.id });
    if (customers.length > 0) {
      await em.removeAndFlush(customers);
    }

    const org = await em.findOne(Organization, { id: testOrganization.id });
    if (org) {
      await em.removeAndFlush(org);
    }
  }

  describe('GET /api/pdf/health', () => {
    it('should return health status', async () => {
      const response = await request(app)
        .get('/api/pdf/health')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.status).toBe('healthy');
      expect(response.body.details).toBeDefined();
      expect(response.body.details.browserReady).toBe(true);
    });
  });

  describe('POST /api/pdf/invoice/:invoiceId', () => {
    it('should generate PDF for invoice', async () => {
      const response = await request(app)
        .post(`/api/pdf/invoice/${testInvoice.id}`)
        .send({
          format: 'A4',
          orientation: 'portrait',
          printBackground: true
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('PDF generated successfully');
      expect(response.body.data).toBeDefined();
      expect(response.body.data.filePath).toBeDefined();
      expect(response.body.data.fileSize).toBeGreaterThan(0);
      expect(response.body.data.generationTime).toBeGreaterThan(0);
    }, 30000); // Increase timeout for PDF generation

    it('should download PDF when download=true', async () => {
      const response = await request(app)
        .post(`/api/pdf/invoice/${testInvoice.id}`)
        .send({
          download: true,
          format: 'A4'
        })
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.body).toBeInstanceOf(Buffer);
    }, 30000);

    it('should return 400 for invalid invoice ID', async () => {
      const response = await request(app)
        .post('/api/pdf/invoice/invalid-uuid')
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 400 for non-existent invoice', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .post(`/api/pdf/invoice/${nonExistentId}`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });

    it('should validate PDF options', async () => {
      const response = await request(app)
        .post(`/api/pdf/invoice/${testInvoice.id}`)
        .send({
          format: 'InvalidFormat',
          orientation: 'invalid',
          scale: 5 // Too high
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
      expect(response.body.errors).toBeDefined();
      expect(response.body.errors.length).toBeGreaterThan(0);
    });
  });

  describe('POST /api/pdf/template/:templateId', () => {
    const sampleInvoiceData = {
      invoice: {
        id: uuidv4(),
        number: 'SAMPLE-001',
        date: '2024-01-01',
        dueDate: '2024-01-31',
        status: 'SENT',
        subtotal: 1000,
        taxAmount: 100,
        total: 1100,
        currency: 'USD',
        paymentTerms: 'Net 30'
      },
      customer: {
        id: uuidv4(),
        name: 'Sample Customer',
        email: 'sample@example.com',
        phone: '555-0123',
        address: {
          street1: '123 Sample St',
          city: 'Sample City',
          state: 'SC',
          postalCode: '12345',
          country: 'US'
        }
      },
      company: {
        name: 'Sample Company',
        address: '456 Company Ave\nCompany City, CC 67890',
        phone: '555-0456',
        email: 'info@sample.com',
        website: 'www.sample.com'
      },
      lineItems: [
        {
          description: 'Sample Service',
          quantity: 1,
          unitPrice: 1000,
          total: 1000,
          taxRate: 0.1,
          taxAmount: 100
        }
      ]
    };

    it('should generate PDF from template with custom data', async () => {
      const response = await request(app)
        .post(`/api/pdf/template/${testTemplate.id}`)
        .send({
          invoiceData: sampleInvoiceData,
          format: 'A4',
          orientation: 'portrait'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('PDF generated successfully');
      expect(response.body.data).toBeDefined();
      expect(response.body.data.pdfBase64).toBeDefined();
      expect(response.body.data.fileSize).toBeGreaterThan(0);
    }, 30000);

    it('should download template PDF when download=true', async () => {
      const response = await request(app)
        .post(`/api/pdf/template/${testTemplate.id}`)
        .send({
          invoiceData: sampleInvoiceData,
          download: true
        })
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.body).toBeInstanceOf(Buffer);
    }, 30000);

    it('should validate invoice data structure', async () => {
      const invalidData = {
        invoiceData: {
          // Missing required fields
          invoice: {},
          customer: {}
        }
      };

      const response = await request(app)
        .post(`/api/pdf/template/${testTemplate.id}`)
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 400 for invalid template ID', async () => {
      const response = await request(app)
        .post('/api/pdf/template/invalid-uuid')
        .send({
          invoiceData: sampleInvoiceData
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/pdf/download/:invoiceId', () => {
    it('should download invoice PDF', async () => {
      const response = await request(app)
        .get(`/api/pdf/download/${testInvoice.id}`)
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toContain('attachment');
      expect(response.headers['content-disposition']).toContain(`invoice-${testInvoice.id}.pdf`);
      expect(response.body).toBeInstanceOf(Buffer);
    }, 30000);

    it('should download with specific template', async () => {
      const response = await request(app)
        .get(`/api/pdf/download/${testInvoice.id}`)
        .query({ templateId: testTemplate.id })
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.body).toBeInstanceOf(Buffer);
    }, 30000);

    it('should return 400 for invalid invoice ID', async () => {
      const response = await request(app)
        .get('/api/pdf/download/invalid-uuid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/pdf/preview/:invoiceId', () => {
    it('should preview invoice PDF inline', async () => {
      const response = await request(app)
        .get(`/api/pdf/preview/${testInvoice.id}`)
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.headers['content-disposition']).toContain('inline');
      expect(response.body).toBeInstanceOf(Buffer);
    }, 30000);

    it('should preview with specific template', async () => {
      const response = await request(app)
        .get(`/api/pdf/preview/${testInvoice.id}`)
        .query({ templateId: testTemplate.id })
        .expect(200);

      expect(response.headers['content-type']).toBe('application/pdf');
      expect(response.body).toBeInstanceOf(Buffer);
    }, 30000);
  });

  describe('POST /api/pdf/batch', () => {
    it('should batch generate PDFs for multiple invoices', async () => {
      // Create additional test invoice
      const em = orm.em.fork();
      const additionalInvoice = em.create(Invoice, {
        organization: testOrganization,
        customer: testCustomer,
        template: testTemplate,
        invoiceNumber: 'PDF-INV-002',
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        subtotal: 500,
        taxAmount: 50,
        total: 550,
        currency: 'USD',
        paymentTerms: 'Net 30'
      });
      await em.persistAndFlush(additionalInvoice);

      const response = await request(app)
        .post('/api/pdf/batch')
        .send({
          invoiceIds: [testInvoice.id, additionalInvoice.id],
          format: 'A4',
          orientation: 'portrait'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('Batch PDF generation completed');
      expect(response.body.data.results).toBeDefined();
      expect(response.body.data.results.length).toBe(2);
      expect(response.body.data.summary.total).toBe(2);
      expect(response.body.data.summary.successful).toBeGreaterThan(0);

      // Clean up
      await em.removeAndFlush(additionalInvoice);
    }, 60000); // Longer timeout for batch processing

    it('should validate batch request', async () => {
      const response = await request(app)
        .post('/api/pdf/batch')
        .send({
          invoiceIds: [], // Empty array
          format: 'A4'
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should limit batch size', async () => {
      const tooManyIds = Array(51).fill(uuidv4()); // More than 50

      const response = await request(app)
        .post('/api/pdf/batch')
        .send({
          invoiceIds: tooManyIds
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/pdf/statistics/:organizationId', () => {
    it('should return PDF statistics', async () => {
      const response = await request(app)
        .get(`/api/pdf/statistics/${testOrganization.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.totalPdfsGenerated).toBeDefined();
      expect(response.body.data.averageGenerationTime).toBeDefined();
      expect(response.body.data.averageFileSize).toBeDefined();
    });

    it('should return 400 for invalid organization ID', async () => {
      const response = await request(app)
        .get('/api/pdf/statistics/invalid-uuid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });
});
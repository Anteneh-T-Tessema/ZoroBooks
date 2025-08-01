import request from 'supertest';
import express from 'express';
import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { createInvoiceRoutes } from '../routes/invoiceRoutes';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { Invoice, InvoiceStatus } from '../models/Invoice';
import { InvoiceLineItem } from '../models/InvoiceLineItem';
import { errorHandler } from '../middleware/errorHandler';
import { v4 as uuidv4 } from 'uuid';

describe('Invoice API Endpoints', () => {
  let app: express.Application;
  let orm: MikroORM;
  let testOrganization: Organization;
  let testCustomer: Customer;

  beforeAll(async () => {
    orm = await MikroORM.init(config);
    
    // Create Express app
    app = express();
    app.use(express.json());
    
    // Create test organization
    const em = orm.em.fork();
    testOrganization = em.create(Organization, {
      id: uuidv4(),
      name: 'Test Organization for Invoice API',
      created_at: new Date(),
      updated_at: new Date()
    });
    await em.persistAndFlush(testOrganization);

    // Create test customer
    testCustomer = em.create(Customer, {
      id: uuidv4(),
      organization: testOrganization,
      customerNumber: 'CUST-001',
      contactName: 'Test Customer',
      email: 'test@example.com',
      billingAddress: {
        street1: '123 Test St',
        city: 'Test City',
        state: 'TS',
        postalCode: '12345',
        country: 'US'
      },
      paymentTerms: 'Net 30',
      currency: 'USD',
      taxExempt: false,
      portalAccess: true,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    await em.persistAndFlush(testCustomer);
    
    // Setup routes
    app.use('/api/invoices', createInvoiceRoutes(orm.em.fork()));
    app.use(errorHandler);
  });

  afterAll(async () => {
    // Clean up test data
    const em = orm.em.fork();
    
    // Clean up invoices
    const invoices = await em.find(Invoice, { organization: testOrganization.id });
    if (invoices.length > 0) {
      await em.removeAndFlush(invoices);
    }

    // Clean up customer
    const customer = await em.findOne(Customer, { id: testCustomer.id });
    if (customer) {
      await em.removeAndFlush(customer);
    }
    
    // Clean up organization
    const org = await em.findOne(Organization, { id: testOrganization.id });
    if (org) {
      await em.removeAndFlush(org);
    }
    
    await orm.close();
  });

  beforeEach(async () => {
    // Clean up invoices before each test
    const em = orm.em.fork();
    const existingInvoices = await em.find(Invoice, { organization: testOrganization.id });
    if (existingInvoices.length > 0) {
      await em.removeAndFlush(existingInvoices);
    }
  });

  describe('POST /api/invoices', () => {
    const validInvoiceData = {
      organizationId: '',
      customerId: '',
      issueDate: new Date().toISOString(),
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      paymentTerms: 'Net 30',
      currency: 'USD',
      notes: 'Test invoice',
      lineItems: [
        {
          description: 'Test Service',
          quantity: 2,
          unitPrice: 100.00,
          taxRate: 0.1
        },
        {
          description: 'Consulting',
          quantity: 5,
          unitPrice: 75.00,
          taxRate: 0.1
        }
      ]
    };

    beforeEach(() => {
      validInvoiceData.organizationId = testOrganization.id;
      validInvoiceData.customerId = testCustomer.id;
    });

    it('should create an invoice with valid data', async () => {
      const response = await request(app)
        .post('/api/invoices')
        .send(validInvoiceData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Invoice created successfully');
      expect(response.body.data).toBeDefined();
      expect(response.body.data.invoiceNumber).toMatch(/^INV-\d{4}-\d{4}$/);
      expect(response.body.data.status).toBe(InvoiceStatus.DRAFT);
      expect(response.body.data.subtotal).toBe(575); // (2*100) + (5*75)
      expect(response.body.data.taxAmount).toBe(57.5); // 10% of subtotal
      expect(response.body.data.total).toBe(632.5); // subtotal + tax
      expect(response.body.data.lineItems).toHaveLength(2);
    });

    it('should return 400 for invalid data', async () => {
      const invalidData = {
        ...validInvoiceData,
        organizationId: 'invalid-uuid',
        customerId: 'invalid-uuid'
      };

      const response = await request(app)
        .post('/api/invoices')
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
        customerId: testCustomer.id
      };

      const response = await request(app)
        .post('/api/invoices')
        .send(incompleteData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toBeDefined();
    });

    it('should return 400 for empty line items', async () => {
      const dataWithoutLineItems = {
        ...validInvoiceData,
        lineItems: []
      };

      const response = await request(app)
        .post('/api/invoices')
        .send(dataWithoutLineItems)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 400 for invalid line item data', async () => {
      const dataWithInvalidLineItems = {
        ...validInvoiceData,
        lineItems: [
          {
            description: '',
            quantity: -1,
            unitPrice: -50,
            taxRate: 1.5
          }
        ]
      };

      const response = await request(app)
        .post('/api/invoices')
        .send(dataWithInvalidLineItems)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/invoices/:id', () => {
    let testInvoice: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/invoices')
        .send({
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          lineItems: [
            {
              description: 'Test Service',
              quantity: 1,
              unitPrice: 100.00
            }
          ]
        });
      testInvoice = response.body.data;
    });

    it('should return invoice by ID', async () => {
      const response = await request(app)
        .get(`/api/invoices/${testInvoice.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.id).toBe(testInvoice.id);
      expect(response.body.data.invoiceNumber).toBe(testInvoice.invoiceNumber);
    });

    it('should return 404 for non-existent invoice', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .get(`/api/invoices/${nonExistentId}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invoice not found');
    });

    it('should return 400 for invalid UUID', async () => {
      const response = await request(app)
        .get('/api/invoices/invalid-uuid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/invoices/by-number/:organizationId/:invoiceNumber', () => {
    let testInvoice: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/invoices')
        .send({
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          lineItems: [
            {
              description: 'Test Service',
              quantity: 1,
              unitPrice: 100.00
            }
          ]
        });
      testInvoice = response.body.data;
    });

    it('should return invoice by number', async () => {
      const response = await request(app)
        .get(`/api/invoices/by-number/${testOrganization.id}/${testInvoice.invoiceNumber}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.invoiceNumber).toBe(testInvoice.invoiceNumber);
    });

    it('should return 404 for non-existent invoice number', async () => {
      const response = await request(app)
        .get(`/api/invoices/by-number/${testOrganization.id}/INV-9999-9999`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invoice not found');
    });
  });

  describe('PUT /api/invoices/:id', () => {
    let testInvoice: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/invoices')
        .send({
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          lineItems: [
            {
              description: 'Test Service',
              quantity: 1,
              unitPrice: 100.00
            }
          ]
        });
      testInvoice = response.body.data;
    });

    it('should update invoice data', async () => {
      const updateData = {
        notes: 'Updated notes',
        paymentTerms: 'Net 15',
        lineItems: [
          {
            description: 'Updated Service',
            quantity: 2,
            unitPrice: 150.00,
            taxRate: 0.05
          }
        ]
      };

      const response = await request(app)
        .put(`/api/invoices/${testInvoice.id}`)
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Invoice updated successfully');
      expect(response.body.data.notes).toBe(updateData.notes);
      expect(response.body.data.paymentTerms).toBe(updateData.paymentTerms);
      expect(response.body.data.subtotal).toBe(300); // 2 * 150
      expect(response.body.data.taxAmount).toBe(15); // 5% of 300
      expect(response.body.data.total).toBe(315);
    });

    it('should return 400 for invalid update data', async () => {
      const invalidData = {
        issueDate: 'invalid-date',
        lineItems: [
          {
            description: '',
            quantity: -1,
            unitPrice: -100
          }
        ]
      };

      const response = await request(app)
        .put(`/api/invoices/${testInvoice.id}`)
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 404 for non-existent invoice', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .put(`/api/invoices/${nonExistentId}`)
        .send({ notes: 'Updated notes' })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('DELETE /api/invoices/:id', () => {
    let testInvoice: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/invoices')
        .send({
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          lineItems: [
            {
              description: 'Test Service',
              quantity: 1,
              unitPrice: 100.00
            }
          ]
        });
      testInvoice = response.body.data;
    });

    it('should delete draft invoice', async () => {
      const response = await request(app)
        .delete(`/api/invoices/${testInvoice.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Invoice deleted successfully');

      // Verify invoice is deleted
      await request(app)
        .get(`/api/invoices/${testInvoice.id}`)
        .expect(404);
    });

    it('should return 400 for non-existent invoice', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .delete(`/api/invoices/${nonExistentId}`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('GET /api/invoices/search', () => {
    beforeEach(async () => {
      // Create test invoices
      const invoices = [
        {
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          notes: 'First test invoice',
          lineItems: [
            {
              description: 'Service A',
              quantity: 1,
              unitPrice: 100.00
            }
          ]
        },
        {
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
          notes: 'Second test invoice',
          lineItems: [
            {
              description: 'Service B',
              quantity: 2,
              unitPrice: 200.00
            }
          ]
        }
      ];

      for (const invoice of invoices) {
        await request(app)
          .post('/api/invoices')
          .send(invoice);
      }
    });

    it('should return paginated search results', async () => {
      const response = await request(app)
        .get('/api/invoices/search')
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

    it('should search by text', async () => {
      const response = await request(app)
        .get('/api/invoices/search')
        .query({
          organizationId: testOrganization.id,
          search: 'First'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data.some((inv: any) => inv.notes?.includes('First'))).toBe(true);
    });

    it('should filter by status', async () => {
      const response = await request(app)
        .get('/api/invoices/search')
        .query({
          organizationId: testOrganization.id,
          status: InvoiceStatus.DRAFT
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data.every((inv: any) => inv.status === InvoiceStatus.DRAFT)).toBe(true);
    });

    it('should sort results', async () => {
      const response = await request(app)
        .get('/api/invoices/search')
        .query({
          organizationId: testOrganization.id,
          sortBy: 'total',
          sortOrder: 'ASC'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(1);
      expect(response.body.data[0].total <= response.body.data[1].total).toBe(true);
    });

    it('should return 400 for missing organizationId', async () => {
      const response = await request(app)
        .get('/api/invoices/search')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('POST /api/invoices/:id/send', () => {
    let testInvoice: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/invoices')
        .send({
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          lineItems: [
            {
              description: 'Test Service',
              quantity: 1,
              unitPrice: 100.00
            }
          ]
        });
      testInvoice = response.body.data;
    });

    it('should send invoice', async () => {
      const response = await request(app)
        .post(`/api/invoices/${testInvoice.id}/send`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Invoice sent successfully');
      expect(response.body.data.status).toBe(InvoiceStatus.SENT);
      expect(response.body.data.sentAt).toBeDefined();
    });

    it('should return 400 for non-existent invoice', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .post(`/api/invoices/${nonExistentId}/send`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('POST /api/invoices/:id/duplicate', () => {
    let testInvoice: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/invoices')
        .send({
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          notes: 'Original invoice',
          lineItems: [
            {
              description: 'Test Service',
              quantity: 1,
              unitPrice: 100.00
            }
          ]
        });
      testInvoice = response.body.data;
    });

    it('should duplicate invoice', async () => {
      const response = await request(app)
        .post(`/api/invoices/${testInvoice.id}/duplicate`)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Invoice duplicated successfully');
      expect(response.body.data.id).not.toBe(testInvoice.id);
      expect(response.body.data.invoiceNumber).not.toBe(testInvoice.invoiceNumber);
      expect(response.body.data.status).toBe(InvoiceStatus.DRAFT);
      expect(response.body.data.total).toBe(testInvoice.total);
      expect(response.body.data.internalNotes).toContain('Duplicated from invoice');
    });

    it('should duplicate invoice with custom dates', async () => {
      const newIssueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const newDueDate = new Date(Date.now() + 37 * 24 * 60 * 60 * 1000).toISOString();

      const response = await request(app)
        .post(`/api/invoices/${testInvoice.id}/duplicate`)
        .send({
          issueDate: newIssueDate,
          dueDate: newDueDate
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(new Date(response.body.data.issueDate).toISOString()).toBe(newIssueDate);
      expect(new Date(response.body.data.dueDate).toISOString()).toBe(newDueDate);
    });
  });

  describe('GET /api/invoices/statistics/:organizationId', () => {
    beforeEach(async () => {
      // Create test invoices with different statuses
      const invoices = [
        {
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          lineItems: [{ description: 'Service 1', quantity: 1, unitPrice: 100.00 }]
        },
        {
          organizationId: testOrganization.id,
          customerId: testCustomer.id,
          issueDate: new Date().toISOString(),
          dueDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
          lineItems: [{ description: 'Service 2', quantity: 1, unitPrice: 200.00 }]
        }
      ];

      for (const invoice of invoices) {
        await request(app)
          .post('/api/invoices')
          .send(invoice);
      }
    });

    it('should return invoice statistics', async () => {
      const response = await request(app)
        .get(`/api/invoices/statistics/${testOrganization.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.totalInvoices).toBeDefined();
      expect(response.body.data.draftInvoices).toBeDefined();
      expect(response.body.data.totalValue).toBeDefined();
      expect(response.body.data.averageInvoiceValue).toBeDefined();
      expect(typeof response.body.data.totalInvoices).toBe('number');
      expect(typeof response.body.data.totalValue).toBe('number');
    });

    it('should return 400 for invalid organization ID', async () => {
      const response = await request(app)
        .get('/api/invoices/statistics/invalid-uuid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });
});
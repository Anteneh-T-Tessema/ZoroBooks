import request from 'supertest';
import express from 'express';
import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { createCustomerRoutes } from '../routes/customerRoutes';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { errorHandler } from '../middleware/errorHandler';
import { v4 as uuidv4 } from 'uuid';

describe('Customer API Endpoints', () => {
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
      name: 'Test Organization for API',
      created_at: new Date(),
      updated_at: new Date()
    });
    await em.persistAndFlush(testOrganization);
    
    // Setup routes
    app.use('/api/customers', createCustomerRoutes(orm.em.fork()));
    app.use(errorHandler);
  });

  afterAll(async () => {
    // Clean up test data
    const em = orm.em.fork();
    const customers = await em.find(Customer, { organization: testOrganization.id });
    if (customers.length > 0) {
      await em.removeAndFlush(customers);
    }
    
    const org = await em.findOne(Organization, { id: testOrganization.id });
    if (org) {
      await em.removeAndFlush(org);
    }
    
    await orm.close();
  });

  beforeEach(async () => {
    // Clean up customers before each test
    const em = orm.em.fork();
    const existingCustomers = await em.find(Customer, { organization: testOrganization.id });
    if (existingCustomers.length > 0) {
      await em.removeAndFlush(existingCustomers);
    }
  });

  describe('POST /api/customers', () => {
    const validCustomerData = {
      organizationId: '',
      contactName: 'John Doe',
      email: 'john.doe@example.com',
      companyName: 'Test Company',
      phone: '+1-555-0123',
      billingAddress: {
        street1: '123 Main St',
        street2: 'Suite 100',
        city: 'New York',
        state: 'NY',
        postalCode: '10001',
        country: 'US'
      },
      paymentTerms: 'Net 30',
      creditLimit: 10000,
      currency: 'USD'
    };

    beforeEach(() => {
      validCustomerData.organizationId = testOrganization.id;
    });

    it('should create a customer with valid data', async () => {
      const response = await request(app)
        .post('/api/customers')
        .send(validCustomerData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Customer created successfully');
      expect(response.body.data).toBeDefined();
      expect(response.body.data.contactName).toBe(validCustomerData.contactName);
      expect(response.body.data.email).toBe(validCustomerData.email);
      expect(response.body.data.customerNumber).toMatch(/^CUST-\d{3}$/);
    });

    it('should return 400 for invalid data', async () => {
      const invalidData = {
        ...validCustomerData,
        email: 'invalid-email',
        organizationId: 'invalid-uuid'
      };

      const response = await request(app)
        .post('/api/customers')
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
        email: 'test@example.com'
      };

      const response = await request(app)
        .post('/api/customers')
        .send(incompleteData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.errors).toBeDefined();
    });

    it('should return 400 for duplicate email', async () => {
      // Create first customer
      await request(app)
        .post('/api/customers')
        .send(validCustomerData)
        .expect(201);

      // Try to create second customer with same email
      const response = await request(app)
        .post('/api/customers')
        .send(validCustomerData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('already exists');
    });
  });

  describe('GET /api/customers/:id', () => {
    let testCustomer: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/customers')
        .send({
          organizationId: testOrganization.id,
          contactName: 'Test Customer',
          email: 'test.customer@example.com',
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      testCustomer = response.body.data;
    });

    it('should return customer by ID', async () => {
      const response = await request(app)
        .get(`/api/customers/${testCustomer.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.id).toBe(testCustomer.id);
      expect(response.body.data.contactName).toBe(testCustomer.contactName);
    });

    it('should return 404 for non-existent customer', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .get(`/api/customers/${nonExistentId}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Customer not found');
    });

    it('should return 400 for invalid UUID', async () => {
      const response = await request(app)
        .get('/api/customers/invalid-uuid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/customers/by-number/:organizationId/:customerNumber', () => {
    let testCustomer: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/customers')
        .send({
          organizationId: testOrganization.id,
          contactName: 'Test Customer',
          email: 'test.customer.number@example.com',
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      testCustomer = response.body.data;
    });

    it('should return customer by number', async () => {
      const response = await request(app)
        .get(`/api/customers/by-number/${testOrganization.id}/${testCustomer.customerNumber}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.customerNumber).toBe(testCustomer.customerNumber);
    });

    it('should return 404 for non-existent customer number', async () => {
      const response = await request(app)
        .get(`/api/customers/by-number/${testOrganization.id}/CUST-999`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Customer not found');
    });
  });

  describe('PUT /api/customers/:id', () => {
    let testCustomer: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/customers')
        .send({
          organizationId: testOrganization.id,
          contactName: 'Test Customer',
          email: 'test.update@example.com',
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      testCustomer = response.body.data;
    });

    it('should update customer data', async () => {
      const updateData = {
        contactName: 'Updated Name',
        companyName: 'Updated Company',
        creditLimit: 15000
      };

      const response = await request(app)
        .put(`/api/customers/${testCustomer.id}`)
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Customer updated successfully');
      expect(response.body.data.contactName).toBe(updateData.contactName);
      expect(response.body.data.companyName).toBe(updateData.companyName);
      expect(response.body.data.creditLimit).toBe(updateData.creditLimit);
    });

    it('should return 400 for invalid update data', async () => {
      const invalidData = {
        email: 'invalid-email',
        creditLimit: -100
      };

      const response = await request(app)
        .put(`/api/customers/${testCustomer.id}`)
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 404 for non-existent customer', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .put(`/api/customers/${nonExistentId}`)
        .send({ contactName: 'Updated Name' })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('DELETE /api/customers/:id', () => {
    let testCustomer: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/customers')
        .send({
          organizationId: testOrganization.id,
          contactName: 'Test Customer',
          email: 'test.delete@example.com',
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      testCustomer = response.body.data;
    });

    it('should delete customer', async () => {
      const response = await request(app)
        .delete(`/api/customers/${testCustomer.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Customer deleted successfully');

      // Verify customer is deleted
      await request(app)
        .get(`/api/customers/${testCustomer.id}`)
        .expect(404);
    });

    it('should return 400 for non-existent customer', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .delete(`/api/customers/${nonExistentId}`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('GET /api/customers/search', () => {
    beforeEach(async () => {
      // Create test customers
      const customers = [
        {
          organizationId: testOrganization.id,
          contactName: 'Alice Johnson',
          email: 'alice@acme.com',
          companyName: 'Acme Corp',
          billingAddress: {
            street1: '123 Main St',
            city: 'New York',
            state: 'NY',
            postalCode: '10001',
            country: 'US'
          },
          paymentTerms: 'Net 30',
          currency: 'USD'
        },
        {
          organizationId: testOrganization.id,
          contactName: 'Bob Smith',
          email: 'bob@techcorp.com',
          companyName: 'Tech Corp',
          billingAddress: {
            street1: '456 Tech Ave',
            city: 'San Francisco',
            state: 'CA',
            postalCode: '94105',
            country: 'US'
          },
          paymentTerms: 'Net 15',
          currency: 'USD'
        }
      ];

      for (const customer of customers) {
        await request(app)
          .post('/api/customers')
          .send(customer);
      }
    });

    it('should return paginated search results', async () => {
      const response = await request(app)
        .get('/api/customers/search')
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
        .get('/api/customers/search')
        .query({
          organizationId: testOrganization.id,
          search: 'Alice'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data.some((c: any) => c.contactName.includes('Alice'))).toBe(true);
    });

    it('should filter by company name', async () => {
      const response = await request(app)
        .get('/api/customers/search')
        .query({
          organizationId: testOrganization.id,
          companyName: 'Acme'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(0);
      expect(response.body.data.every((c: any) => c.companyName?.includes('Acme'))).toBe(true);
    });

    it('should sort results', async () => {
      const response = await request(app)
        .get('/api/customers/search')
        .query({
          organizationId: testOrganization.id,
          sortBy: 'contactName',
          sortOrder: 'ASC'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.length).toBeGreaterThan(1);
      expect(response.body.data[0].contactName <= response.body.data[1].contactName).toBe(true);
    });

    it('should return 400 for missing organizationId', async () => {
      const response = await request(app)
        .get('/api/customers/search')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/customers/:id/balance', () => {
    let testCustomer: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/customers')
        .send({
          organizationId: testOrganization.id,
          contactName: 'Balance Test Customer',
          email: 'balance.test@example.com',
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      testCustomer = response.body.data;
    });

    it('should return customer balance', async () => {
      const response = await request(app)
        .get(`/api/customers/${testCustomer.id}/balance`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.totalOutstanding).toBeDefined();
      expect(response.body.data.overdueAmount).toBeDefined();
      expect(response.body.data.currentAmount).toBeDefined();
      expect(response.body.data.currency).toBeDefined();
    });

    it('should return 400 for non-existent customer', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .get(`/api/customers/${nonExistentId}/balance`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });
  });

  describe('GET /api/customers/:id/invoices', () => {
    let testCustomer: any;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/customers')
        .send({
          organizationId: testOrganization.id,
          contactName: 'Invoice Test Customer',
          email: 'invoice.test@example.com',
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      testCustomer = response.body.data;
    });

    it('should return customer invoices', async () => {
      const response = await request(app)
        .get(`/api/customers/${testCustomer.id}/invoices`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.pagination).toBeDefined();
      expect(response.body.pagination.page).toBe(1);
      expect(response.body.pagination.limit).toBe(20);
      expect(response.body.pagination.total).toBeDefined();
    });

    it('should return 400 for non-existent customer', async () => {
      const nonExistentId = uuidv4();
      const response = await request(app)
        .get(`/api/customers/${nonExistentId}/invoices`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('not found');
    });

    it('should support pagination parameters', async () => {
      const response = await request(app)
        .get(`/api/customers/${testCustomer.id}/invoices`)
        .query({ page: 1, limit: 5 })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.pagination.page).toBe(1);
      expect(response.body.pagination.limit).toBe(5);
    });
  });

  describe('GET /api/customers/statistics/:organizationId', () => {
    it('should return customer statistics', async () => {
      const response = await request(app)
        .get(`/api/customers/statistics/${testOrganization.id}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeDefined();
      expect(response.body.data.totalCustomers).toBeDefined();
      expect(response.body.data.activeCustomers).toBeDefined();
      expect(response.body.data.customersWithPortalAccess).toBeDefined();
      expect(response.body.data.averageCreditLimit).toBeDefined();
      expect(Array.isArray(response.body.data.topCurrencies)).toBe(true);
      expect(Array.isArray(response.body.data.recentCustomers)).toBe(true);
    });

    it('should return 400 for invalid organization ID', async () => {
      const response = await request(app)
        .get('/api/customers/statistics/invalid-uuid')
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });
});
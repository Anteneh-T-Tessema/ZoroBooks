import request from 'supertest';
import { Express } from 'express';
import { MikroORM } from '@mikro-orm/core';
import { createApp } from '../../app';
import { TestSetup, TestDatabase } from '../setup/testSetup';

describe('Customer API Integration Tests', () => {
  let app: Express;
  let testDb: TestDatabase;
  let authToken: string;

  beforeAll(async () => {
    testDb = await TestSetup.createTestDatabase('customer_api');
    app = await createApp(testDb.orm);
    
    // Mock authentication for tests
    authToken = 'test-auth-token';
    
    // Mock auth middleware to bypass authentication
    jest.mock('../../middleware/auth', () => ({
      authenticateToken: (req: any, res: any, next: any) => {
        req.user = {
          id: 'test-user-id',
          organizationId: 'test-org-id',
          email: 'test@example.com'
        };
        next();
      }
    }));
  });

  afterAll(async () => {
    await TestSetup.cleanupTestDatabase('customer_api');
  });

  beforeEach(async () => {
    // Clear database before each test
    const em = testDb.orm.em.fork();
    await em.nativeDelete('Customer', {});
    await em.flush();
  });

  describe('POST /api/v1/customers', () => {
    it('should create a new customer successfully', async () => {
      const customerData = {
        companyName: 'Test Company',
        contactName: 'John Doe',
        email: 'john@test.com',
        phone: '+1-555-123-4567',
        billingAddress: {
          street1: '123 Test Street',
          city: 'Test City',
          state: 'TS',
          postalCode: '12345',
          country: 'US'
        },
        paymentTerms: 'Net 30',
        creditLimit: 10000.00,
        currency: 'USD'
      };

      const response = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${authToken}`)
        .send(customerData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        companyName: 'Test Company',
        contactName: 'John Doe',
        email: 'john@test.com',
        customerNumber: expect.stringMatching(/^CUST-\d{3}$/)
      });
      expect(response.body.data.id).toBeDefined();
      expect(response.body.data.createdAt).toBeDefined();
    });

    it('should return validation error for missing required fields', async () => {
      const invalidData = {
        companyName: 'Test Company'
        // Missing required fields
      };

      const response = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${authToken}`)
        .send(invalidData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toContain('required');
    });

    it('should return validation error for invalid email format', async () => {
      const customerData = {
        companyName: 'Test Company',
        contactName: 'John Doe',
        email: 'invalid-email',
        billingAddress: {
          street1: '123 Test Street',
          city: 'Test City',
          state: 'TS',
          postalCode: '12345',
          country: 'US'
        }
      };

      const response = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${authToken}`)
        .send(customerData)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('VALIDATION_ERROR');
      expect(response.body.error.message).toContain('email');
    });
  });

  describe('GET /api/v1/customers/:id', () => {
    let customerId: string;

    beforeEach(async () => {
      // Create a test customer
      const response = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          companyName: 'Test Company',
          contactName: 'John Doe',
          email: 'john@test.com',
          billingAddress: {
            street1: '123 Test Street',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      
      customerId = response.body.data.id;
    });

    it('should retrieve customer by ID successfully', async () => {
      const response = await request(app)
        .get(`/api/v1/customers/${customerId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        id: customerId,
        companyName: 'Test Company',
        contactName: 'John Doe',
        email: 'john@test.com'
      });
    });

    it('should return 404 for non-existent customer', async () => {
      const nonExistentId = '123e4567-e89b-12d3-a456-426614174000';
      
      const response = await request(app)
        .get(`/api/v1/customers/${nonExistentId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('CUSTOMER_NOT_FOUND');
    });
  });

  describe('GET /api/v1/customers', () => {
    beforeEach(async () => {
      // Create multiple test customers
      const customers = [
        { companyName: 'Company A', contactName: 'Alice', email: 'alice@test.com' },
        { companyName: 'Company B', contactName: 'Bob', email: 'bob@test.com' },
        { companyName: 'Company C', contactName: 'Charlie', email: 'charlie@test.com' }
      ];

      for (const customer of customers) {
        await request(app)
          .post('/api/v1/customers')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            ...customer,
            billingAddress: {
              street1: '123 Test Street',
              city: 'Test City',
              state: 'TS',
              postalCode: '12345',
              country: 'US'
            }
          });
      }
    });

    it('should list customers with pagination', async () => {
      const response = await request(app)
        .get('/api/v1/customers?page=1&limit=2')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.customers).toHaveLength(2);
      expect(response.body.data.pagination).toMatchObject({
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
        hasNext: true,
        hasPrev: false
      });
    });

    it('should filter customers by search term', async () => {
      const response = await request(app)
        .get('/api/v1/customers?search=Company A')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.customers).toHaveLength(1);
      expect(response.body.data.customers[0].companyName).toBe('Company A');
    });
  });

  describe('PUT /api/v1/customers/:id', () => {
    let customerId: string;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          companyName: 'Original Company',
          contactName: 'John Doe',
          email: 'john@test.com',
          billingAddress: {
            street1: '123 Test Street',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      
      customerId = response.body.data.id;
    });

    it('should update customer successfully', async () => {
      const updateData = {
        companyName: 'Updated Company',
        creditLimit: 15000.00
      };

      const response = await request(app)
        .put(`/api/v1/customers/${customerId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        id: customerId,
        companyName: 'Updated Company',
        creditLimit: 15000.00,
        contactName: 'John Doe' // Should remain unchanged
      });
    });

    it('should return 404 for non-existent customer update', async () => {
      const nonExistentId = '123e4567-e89b-12d3-a456-426614174000';
      
      const response = await request(app)
        .put(`/api/v1/customers/${nonExistentId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({ companyName: 'Updated Company' })
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('CUSTOMER_NOT_FOUND');
    });
  });

  describe('DELETE /api/v1/customers/:id', () => {
    let customerId: string;

    beforeEach(async () => {
      const response = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          companyName: 'Test Company',
          contactName: 'John Doe',
          email: 'john@test.com',
          billingAddress: {
            street1: '123 Test Street',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        });
      
      customerId = response.body.data.id;
    });

    it('should delete customer successfully', async () => {
      const response = await request(app)
        .delete(`/api/v1/customers/${customerId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('deleted');

      // Verify customer is deleted
      await request(app)
        .get(`/api/v1/customers/${customerId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);
    });

    it('should return 404 for non-existent customer deletion', async () => {
      const nonExistentId = '123e4567-e89b-12d3-a456-426614174000';
      
      const response = await request(app)
        .delete(`/api/v1/customers/${nonExistentId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('CUSTOMER_NOT_FOUND');
    });
  });

  describe('Authentication and Authorization', () => {
    it('should return 401 for requests without authentication', async () => {
      const response = await request(app)
        .get('/api/v1/customers')
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('UNAUTHORIZED');
    });

    it('should return 401 for requests with invalid token', async () => {
      const response = await request(app)
        .get('/api/v1/customers')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVALID_TOKEN');
    });
  });

  describe('Rate Limiting', () => {
    it('should enforce rate limits', async () => {
      // Make multiple rapid requests to trigger rate limiting
      const requests = Array(101).fill(null).map(() =>
        request(app)
          .get('/api/v1/customers')
          .set('Authorization', `Bearer ${authToken}`)
      );

      const responses = await Promise.allSettled(requests);
      
      // Some requests should be rate limited
      const rateLimitedResponses = responses.filter(
        (result) => result.status === 'fulfilled' && result.value.status === 429
      );

      expect(rateLimitedResponses.length).toBeGreaterThan(0);
    });
  });
});
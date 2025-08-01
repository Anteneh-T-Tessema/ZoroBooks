import request from 'supertest';
import express from 'express';
import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { createCustomerPortalAuthRoutes } from '../routes/customerPortalAuthRoutes';
import { Customer } from '../models/Customer';
import { CustomerPortalAccess } from '../models/CustomerPortalAccess';
import { CustomerPortalSession } from '../models/CustomerPortalSession';
import { Organization } from '../models/Organization';
import { errorHandler } from '../middleware/errorHandler';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';

describe('CustomerPortalAuthController', () => {
  let app: express.Application;
  let orm: MikroORM;
  let organization: Organization;
  let customer: Customer;
  let portalAccess: CustomerPortalAccess;

  beforeAll(async () => {
    orm = await MikroORM.init(config);
    
    // Create Express app
    app = express();
    app.use(express.json());
    
    // Setup routes
    app.use('/api/portal/auth', createCustomerPortalAuthRoutes(orm.em.fork()));
    app.use(errorHandler);
  });

  beforeEach(async () => {
    // Clean up database
    await orm.em.nativeDelete(CustomerPortalSession, {});
    await orm.em.nativeDelete(CustomerPortalAccess, {});
    await orm.em.nativeDelete(Customer, {});
    await orm.em.nativeDelete(Organization, {});

    // Create test organization
    organization = orm.em.create(Organization, {
      id: uuidv4(),
      name: 'Test Organization',
      created_at: new Date(),
      updated_at: new Date()
    });

    // Create test customer
    customer = orm.em.create(Customer, {
      organization,
      customerNumber: 'CUST-001',
      contactName: 'John Doe',
      email: 'john@example.com',
      billingAddress: {
        street1: '123 Main St',
        city: 'Anytown',
        state: 'CA',
        postalCode: '12345',
        country: 'US'
      },
      portalAccess: true
    });

    // Create test portal access
    const passwordHash = await bcrypt.hash('TestPassword123!', 12);
    portalAccess = orm.em.create(CustomerPortalAccess, {
      customer,
      username: 'johndoe',
      passwordHash,
      passwordChangedAt: new Date(),
      emailVerifiedAt: new Date()
    });

    await orm.em.persistAndFlush([organization, customer, portalAccess]);
    orm.em.clear();
  });

  afterAll(async () => {
    // Clean up test data
    const em = orm.em.fork();
    await em.nativeDelete(CustomerPortalSession, {});
    await em.nativeDelete(CustomerPortalAccess, {});
    await em.nativeDelete(Customer, {});
    await em.nativeDelete(Organization, {});
    await orm.close();
  });

  afterEach(async () => {
    orm.em.clear();
  });

  describe('POST /api/portal/auth/login', () => {
    it('should login successfully with valid credentials', async () => {
      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'johndoe',
          password: 'TestPassword123!'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('accessToken');
      expect(response.body.data).toHaveProperty('customer');
      expect(response.body.data.customer.contactName).toBe('John Doe');
      expect(response.headers['set-cookie']).toBeDefined();
    });

    it('should fail with invalid username', async () => {
      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'invaliduser',
          password: 'TestPassword123!'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid credentials');
    });

    it('should fail with invalid password', async () => {
      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'johndoe',
          password: 'wrongpassword'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid credentials');
    });

    it('should require MFA when enabled', async () => {
      // Enable MFA for the portal access
      const em = orm.em.fork();
      const testPortalAccess = await em.findOneOrFail(CustomerPortalAccess, { username: 'johndoe' });
      testPortalAccess.mfaEnabled = true;
      testPortalAccess.mfaSecret = 'JBSWY3DPEHPK3PXP';
      await em.persistAndFlush(testPortalAccess);

      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'johndoe',
          password: 'TestPassword123!'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(false);
      expect(response.body.requiresMfa).toBe(true);
      expect(response.body.message).toBe('MFA code required');
    });

    it('should lock account after multiple failed attempts', async () => {
      // Make multiple failed login attempts
      for (let i = 0; i < 5; i++) {
        await request(app)
          .post('/api/portal/auth/login')
          .send({
            username: 'johndoe',
            password: 'wrongpassword'
          });
      }

      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'johndoe',
          password: 'TestPassword123!'
        });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Account is temporarily locked. Please try again later.');
    });

    it('should validate input parameters', async () => {
      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'ab', // Too short
          password: '123' // Too short
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
      expect(response.body.errors).toBeDefined();
    });
  });

  describe('POST /api/portal/auth/register', () => {
    beforeEach(async () => {
      // Remove existing portal access for registration tests
      const em = orm.em.fork();
      await em.nativeDelete(CustomerPortalAccess, { customer: customer.id });
    });

    it('should register successfully with valid data', async () => {
      const response = await request(app)
        .post('/api/portal/auth/register')
        .send({
          customerId: customer.id,
          username: 'newuser',
          password: 'NewPassword123!',
          email: 'john@example.com'
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.username).toBe('newuser');
      expect(response.body.data.verificationRequired).toBe(true);
    });

    it('should fail with invalid customer ID', async () => {
      const response = await request(app)
        .post('/api/portal/auth/register')
        .send({
          customerId: '00000000-0000-0000-0000-000000000000',
          username: 'newuser',
          password: 'NewPassword123!',
          email: 'john@example.com'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Customer not found or portal access not enabled');
    });

    it('should fail with duplicate username', async () => {
      // Create portal access first
      await request(app)
        .post('/api/portal/auth/register')
        .send({
          customerId: customer.id,
          username: 'duplicateuser',
          password: 'NewPassword123!',
          email: 'john@example.com'
        });

      // Try to create another with same username
      const response = await request(app)
        .post('/api/portal/auth/register')
        .send({
          customerId: customer.id,
          username: 'duplicateuser',
          password: 'AnotherPassword123!',
          email: 'john2@example.com'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Username already taken');
    });

    it('should validate password strength', async () => {
      const response = await request(app)
        .post('/api/portal/auth/register')
        .send({
          customerId: customer.id,
          username: 'newuser',
          password: 'weakpass', // Doesn't meet requirements
          email: 'john@example.com'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });
  });

  describe('POST /api/portal/auth/forgot-password', () => {
    it('should always return success to prevent username enumeration', async () => {
      const response = await request(app)
        .post('/api/portal/auth/forgot-password')
        .send({
          username: 'nonexistentuser'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('If an account with that username exists');
    });

    it('should generate reset token for valid username', async () => {
      const response = await request(app)
        .post('/api/portal/auth/forgot-password')
        .send({
          username: 'johndoe'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      // Verify reset token was generated in database
      const em = orm.em.fork();
      const updatedPortalAccess = await em.findOneOrFail(CustomerPortalAccess, { username: 'johndoe' });
      expect(updatedPortalAccess.passwordResetToken).toBeDefined();
      expect(updatedPortalAccess.passwordResetExpiry).toBeDefined();
    });
  });

  describe('POST /api/portal/auth/reset-password', () => {
    let resetToken: string;

    beforeEach(async () => {
      // Generate reset token
      const em = orm.em.fork();
      const testPortalAccess = await em.findOneOrFail(CustomerPortalAccess, { username: 'johndoe' });
      resetToken = testPortalAccess.generatePasswordResetToken();
      await em.persistAndFlush(testPortalAccess);
    });

    it('should reset password with valid token', async () => {
      const response = await request(app)
        .post('/api/portal/auth/reset-password')
        .send({
          token: resetToken,
          password: 'NewPassword123!'
        });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Password reset successfully');

      // Verify password was changed
      const em = orm.em.fork();
      const updatedPortalAccess = await em.findOneOrFail(CustomerPortalAccess, { username: 'johndoe' });
      const isNewPasswordValid = await bcrypt.compare('NewPassword123!', updatedPortalAccess.passwordHash);
      expect(isNewPasswordValid).toBe(true);
      expect(updatedPortalAccess.passwordResetToken).toBeUndefined();
    });

    it('should fail with invalid token', async () => {
      const response = await request(app)
        .post('/api/portal/auth/reset-password')
        .send({
          token: 'invalidtoken',
          password: 'NewPassword123!'
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid or expired reset token');
    });
  });

  describe('Authenticated routes', () => {
    let accessToken: string;

    beforeEach(async () => {
      // Login to get access token
      const loginResponse = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'johndoe',
          password: 'TestPassword123!'
        });

      accessToken = loginResponse.body.data.accessToken;
    });

    describe('GET /api/portal/auth/profile', () => {
      it('should return user profile when authenticated', async () => {
        const response = await request(app)
          .get('/api/portal/auth/profile')
          .set('Authorization', `Bearer ${accessToken}`);

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.data.customer.contactName).toBe('John Doe');
        expect(response.body.data.portalAccess.username).toBe('johndoe');
      });

      it('should fail without authentication', async () => {
        const response = await request(app)
          .get('/api/portal/auth/profile');

        expect(response.status).toBe(401);
        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe('Access token required');
      });
    });

    describe('PUT /api/portal/auth/change-password', () => {
      it('should change password successfully', async () => {
        const response = await request(app)
          .put('/api/portal/auth/change-password')
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            currentPassword: 'TestPassword123!',
            newPassword: 'NewPassword123!'
          });

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.message).toBe('Password changed successfully');

        // Verify password was changed
        const em = orm.em.fork();
        const updatedPortalAccess = await em.findOneOrFail(CustomerPortalAccess, { username: 'johndoe' });
        const isNewPasswordValid = await bcrypt.compare('NewPassword123!', updatedPortalAccess.passwordHash);
        expect(isNewPasswordValid).toBe(true);
      });

      it('should fail with incorrect current password', async () => {
        const response = await request(app)
          .put('/api/portal/auth/change-password')
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            currentPassword: 'WrongPassword123!',
            newPassword: 'NewPassword123!'
          });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe('Current password is incorrect');
      });
    });

    describe('POST /api/portal/auth/setup-mfa', () => {
      it('should setup MFA successfully', async () => {
        const response = await request(app)
          .post('/api/portal/auth/setup-mfa')
          .set('Authorization', `Bearer ${accessToken}`);

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.data.secret).toBeDefined();
        expect(response.body.data.qrCodeUrl).toBeDefined();
        expect(response.body.data.backupCodes).toBeDefined();
        expect(response.body.data.backupCodes).toHaveLength(10);
      });
    });

    describe('POST /api/portal/auth/logout', () => {
      it('should logout successfully', async () => {
        const response = await request(app)
          .post('/api/portal/auth/logout')
          .set('Authorization', `Bearer ${accessToken}`);

        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.message).toBe('Logged out successfully');
      });
    });
  });

  describe('Session management', () => {
    it('should refresh token successfully', async () => {
      // Login to get refresh token
      const loginResponse = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'johndoe',
          password: 'TestPassword123!'
        });

      const cookies = loginResponse.headers['set-cookie'];

      const response = await request(app)
        .post('/api/portal/auth/refresh')
        .set('Cookie', cookies);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.accessToken).toBeDefined();
      expect(response.body.data.expiresIn).toBeDefined();
    });

    it('should fail refresh without token', async () => {
      const response = await request(app)
        .post('/api/portal/auth/refresh');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Refresh token not provided');
    });
  });

  describe('Email verification', () => {
    let verificationToken: string;

    beforeEach(async () => {
      const em = orm.em.fork();
      const testPortalAccess = await em.findOneOrFail(CustomerPortalAccess, { username: 'johndoe' });
      testPortalAccess.emailVerifiedAt = undefined; // Reset verification
      verificationToken = testPortalAccess.generateEmailVerificationToken();
      await em.persistAndFlush(testPortalAccess);
    });

    it('should verify email successfully', async () => {
      const response = await request(app)
        .get(`/api/portal/auth/verify-email/${verificationToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Email verified successfully');

      // Verify email was marked as verified
      const em = orm.em.fork();
      const updatedPortalAccess = await em.findOneOrFail(CustomerPortalAccess, { username: 'johndoe' });
      expect(updatedPortalAccess.emailVerifiedAt).toBeDefined();
      expect(updatedPortalAccess.emailVerificationToken).toBeUndefined();
    });

    it('should fail with invalid token', async () => {
      const response = await request(app)
        .get('/api/portal/auth/verify-email/invalidtoken');

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid verification token');
    });
  });

  describe('Security features', () => {
    it('should set security headers', async () => {
      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'johndoe',
          password: 'TestPassword123!'
        });

      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-xss-protection']).toBe('1; mode=block');
    });

    it('should track login history', async () => {
      await request(app)
        .post('/api/portal/auth/login')
        .send({
          username: 'johndoe',
          password: 'TestPassword123!'
        });

      const em = orm.em.fork();
      const updatedPortalAccess = await em.findOneOrFail(CustomerPortalAccess, { username: 'johndoe' });
      expect(updatedPortalAccess.loginHistory).toBeDefined();
      expect(updatedPortalAccess.loginHistory!.length).toBeGreaterThan(0);
      expect(updatedPortalAccess.loginHistory![0].success).toBe(true);
    });
  });
});
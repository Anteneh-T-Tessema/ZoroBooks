import request from 'supertest';
import express from 'express';
import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { createCustomerPortalAuthRoutes } from '../routes/customerPortalAuth';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { errorHandler } from '../middleware/errorHandler';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcrypt';

describe('Customer Portal Authentication', () => {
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
      name: 'Test Organization for Portal Auth',
      created_at: new Date(),
      updated_at: new Date()
    });
    await em.persistAndFlush(testOrganization);

    // Create test customer
    testCustomer = em.create(Customer, {
      id: uuidv4(),
      organization: testOrganization,
      customerNumber: 'CUST-001',
      contactName: 'John Doe',
      email: 'john.doe@example.com',
      billingAddress: {
        street1: '123 Main St',
        city: 'New York',
        state: 'NY',
        postalCode: '10001',
        country: 'US'
      },
      paymentTerms: 'Net 30',
      taxExempt: false,
      currency: 'USD',
      portalAccess: true,
      emailVerified: true,
      mfaEnabled: false,
      loginAttempts: 0,
      createdAt: new Date(),
      updatedAt: new Date()
    });
    await em.persistAndFlush(testCustomer);
    
    // Setup routes
    app.use('/api/portal/auth', createCustomerPortalAuthRoutes(orm.em.fork()));
    app.use(errorHandler);
  });

  afterAll(async () => {
    // Clean up test data
    const em = orm.em.fork();
    
    const customer = await em.findOne(Customer, { id: testCustomer.id });
    if (customer) {
      await em.removeAndFlush(customer);
    }
    
    const org = await em.findOne(Organization, { id: testOrganization.id });
    if (org) {
      await em.removeAndFlush(org);
    }
    
    await orm.close();
  });

  beforeEach(async () => {
    // Reset customer state before each test
    const em = orm.em.fork();
    const customer = await em.findOne(Customer, { id: testCustomer.id });
    if (customer) {
      customer.portalPasswordHash = undefined;
      customer.loginAttempts = 0;
      customer.lockUntil = undefined;
      customer.mfaEnabled = false;
      customer.mfaSecret = undefined;
      customer.passwordResetToken = undefined;
      customer.passwordResetExpires = undefined;
      customer.emailVerificationToken = undefined;
      customer.emailVerified = true;
      await em.persistAndFlush(customer);
    }
  });

  describe('POST /api/portal/auth/register', () => {
    const validRegisterData = {
      email: 'john.doe@example.com',
      password: 'SecurePass123!',
      organizationId: ''
    };

    beforeEach(() => {
      validRegisterData.organizationId = testOrganization.id;
    });

    it('should register a customer successfully', async () => {
      const response = await request(app)
        .post('/api/portal/auth/register')
        .send(validRegisterData)
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('Registration successful');
      expect(response.body.data.customerId).toBeDefined();
      expect(response.body.data.emailVerificationToken).toBeDefined();
    });

    it('should return 400 for invalid email', async () => {
      const response = await request(app)
        .post('/api/portal/auth/register')
        .send({
          ...validRegisterData,
          email: 'invalid-email'
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should return 400 for weak password', async () => {
      const response = await request(app)
        .post('/api/portal/auth/register')
        .send({
          ...validRegisterData,
          password: 'weak'
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Password does not meet requirements');
    });

    it('should return 400 for non-existent customer', async () => {
      const response = await request(app)
        .post('/api/portal/auth/register')
        .send({
          ...validRegisterData,
          email: 'nonexistent@example.com'
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Customer record not found');
    });
  });

  describe('POST /api/portal/auth/verify-email', () => {
    it('should verify email successfully', async () => {
      // First register to get verification token
      const registerResponse = await request(app)
        .post('/api/portal/auth/register')
        .send({
          email: testCustomer.email,
          password: 'SecurePass123!',
          organizationId: testOrganization.id
        });

      const verificationToken = registerResponse.body.data.emailVerificationToken;

      const response = await request(app)
        .post('/api/portal/auth/verify-email')
        .send({ token: verificationToken })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('Email verified successfully');
    });

    it('should return 400 for invalid token', async () => {
      const response = await request(app)
        .post('/api/portal/auth/verify-email')
        .send({ token: 'invalid-token' })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Invalid verification token');
    });
  });

  describe('POST /api/portal/auth/login', () => {
    let accessToken: string;

    beforeEach(async () => {
      // Set up customer with password
      const em = orm.em.fork();
      const customer = await em.findOne(Customer, { id: testCustomer.id });
      if (customer) {
        customer.portalPasswordHash = await bcrypt.hash('SecurePass123!', 12);
        customer.emailVerified = true;
        await em.persistAndFlush(customer);
      }
    });

    it('should login successfully with valid credentials', async () => {
      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          email: testCustomer.email,
          password: 'SecurePass123!',
          organizationId: testOrganization.id
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Login successful');
      expect(response.body.data.accessToken).toBeDefined();
      expect(response.body.data.refreshToken).toBeDefined();
      expect(response.body.data.expiresIn).toBeDefined();

      accessToken = response.body.data.accessToken;
    });

    it('should return 401 for invalid credentials', async () => {
      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          email: testCustomer.email,
          password: 'WrongPassword',
          organizationId: testOrganization.id
        })
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid credentials');
    });

    it('should return 403 for unverified email', async () => {
      // Set email as unverified
      const em = orm.em.fork();
      const customer = await em.findOne(Customer, { id: testCustomer.id });
      if (customer) {
        customer.emailVerified = false;
        await em.persistAndFlush(customer);
      }

      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          email: testCustomer.email,
          password: 'SecurePass123!',
          organizationId: testOrganization.id
        })
        .expect(403);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('verify your email');
    });

    it('should lock account after max failed attempts', async () => {
      // Make multiple failed login attempts
      for (let i = 0; i < 5; i++) {
        await request(app)
          .post('/api/portal/auth/login')
          .send({
            email: testCustomer.email,
            password: 'WrongPassword',
            organizationId: testOrganization.id
          });
      }

      // Next attempt should return locked status
      const response = await request(app)
        .post('/api/portal/auth/login')
        .send({
          email: testCustomer.email,
          password: 'SecurePass123!',
          organizationId: testOrganization.id
        })
        .expect(423);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Account is locked');
    });
  });

  describe('POST /api/portal/auth/refresh', () => {
    let refreshToken: string;

    beforeEach(async () => {
      // Set up customer and login to get refresh token
      const em = orm.em.fork();
      const customer = await em.findOne(Customer, { id: testCustomer.id });
      if (customer) {
        customer.portalPasswordHash = await bcrypt.hash('SecurePass123!', 12);
        customer.emailVerified = true;
        await em.persistAndFlush(customer);
      }

      const loginResponse = await request(app)
        .post('/api/portal/auth/login')
        .send({
          email: testCustomer.email,
          password: 'SecurePass123!',
          organizationId: testOrganization.id
        });

      refreshToken = loginResponse.body.data.refreshToken;
    });

    it('should refresh token successfully', async () => {
      const response = await request(app)
        .post('/api/portal/auth/refresh')
        .send({ refreshToken })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Token refreshed successfully');
      expect(response.body.data.accessToken).toBeDefined();
      expect(response.body.data.refreshToken).toBeDefined();
    });

    it('should return 401 for invalid refresh token', async () => {
      const response = await request(app)
        .post('/api/portal/auth/refresh')
        .send({ refreshToken: 'invalid-token' })
        .expect(401);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid refresh token');
    });
  });

  describe('POST /api/portal/auth/forgot-password', () => {
    it('should request password reset successfully', async () => {
      const response = await request(app)
        .post('/api/portal/auth/forgot-password')
        .send({
          email: testCustomer.email,
          organizationId: testOrganization.id
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('password reset email');
      expect(response.body.data.resetToken).toBeDefined();
    });

    it('should return same message for non-existent email', async () => {
      const response = await request(app)
        .post('/api/portal/auth/forgot-password')
        .send({
          email: 'nonexistent@example.com',
          organizationId: testOrganization.id
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('password reset email');
    });
  });

  describe('POST /api/portal/auth/reset-password', () => {
    let resetToken: string;

    beforeEach(async () => {
      // Request password reset to get token
      const resetResponse = await request(app)
        .post('/api/portal/auth/forgot-password')
        .send({
          email: testCustomer.email,
          organizationId: testOrganization.id
        });

      resetToken = resetResponse.body.data.resetToken;
    });

    it('should reset password successfully', async () => {
      const response = await request(app)
        .post('/api/portal/auth/reset-password')
        .send({
          token: resetToken,
          newPassword: 'NewSecurePass123!'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('Password reset successful');
    });

    it('should return 400 for invalid token', async () => {
      const response = await request(app)
        .post('/api/portal/auth/reset-password')
        .send({
          token: 'invalid-token',
          newPassword: 'NewSecurePass123!'
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Invalid or expired reset token');
    });

    it('should return 400 for weak password', async () => {
      const response = await request(app)
        .post('/api/portal/auth/reset-password')
        .send({
          token: resetToken,
          newPassword: 'weak'
        })
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Password does not meet requirements');
    });
  });

  describe('Authenticated routes', () => {
    let accessToken: string;

    beforeEach(async () => {
      // Set up customer and login to get access token
      const em = orm.em.fork();
      const customer = await em.findOne(Customer, { id: testCustomer.id });
      if (customer) {
        customer.portalPasswordHash = await bcrypt.hash('SecurePass123!', 12);
        customer.emailVerified = true;
        await em.persistAndFlush(customer);
      }

      const loginResponse = await request(app)
        .post('/api/portal/auth/login')
        .send({
          email: testCustomer.email,
          password: 'SecurePass123!',
          organizationId: testOrganization.id
        });

      accessToken = loginResponse.body.data.accessToken;
    });

    describe('GET /api/portal/auth/me', () => {
      it('should get session info successfully', async () => {
        const response = await request(app)
          .get('/api/portal/auth/me')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        expect(response.body.success).toBe(true);
        expect(response.body.data.customer).toBeDefined();
        expect(response.body.data.customer.email).toBe(testCustomer.email);
        expect(response.body.data.mfaEnabled).toBe(false);
        expect(response.body.data.emailVerified).toBe(true);
      });

      it('should return 401 without token', async () => {
        const response = await request(app)
          .get('/api/portal/auth/me')
          .expect(401);

        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe('Access token required');
      });
    });

    describe('POST /api/portal/auth/change-password', () => {
      it('should change password successfully', async () => {
        const response = await request(app)
          .post('/api/portal/auth/change-password')
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            currentPassword: 'SecurePass123!',
            newPassword: 'NewSecurePass123!'
          })
          .expect(200);

        expect(response.body.success).toBe(true);
        expect(response.body.message).toBe('Password changed successfully');
      });

      it('should return 400 for incorrect current password', async () => {
        const response = await request(app)
          .post('/api/portal/auth/change-password')
          .set('Authorization', `Bearer ${accessToken}`)
          .send({
            currentPassword: 'WrongPassword',
            newPassword: 'NewSecurePass123!'
          })
          .expect(400);

        expect(response.body.success).toBe(false);
        expect(response.body.message).toBe('Current password is incorrect');
      });
    });

    describe('POST /api/portal/auth/logout', () => {
      it('should logout successfully', async () => {
        const response = await request(app)
          .post('/api/portal/auth/logout')
          .set('Authorization', `Bearer ${accessToken}`)
          .expect(200);

        expect(response.body.success).toBe(true);
        expect(response.body.message).toBe('Logout successful');
      });
    });

    describe('MFA endpoints', () => {
      describe('POST /api/portal/auth/mfa/setup', () => {
        it('should setup MFA successfully', async () => {
          const response = await request(app)
            .post('/api/portal/auth/mfa/setup')
            .set('Authorization', `Bearer ${accessToken}`)
            .expect(200);

          expect(response.body.success).toBe(true);
          expect(response.body.message).toContain('MFA setup initiated');
          expect(response.body.data.secret).toBeDefined();
          expect(response.body.data.qrCodeUrl).toBeDefined();
          expect(response.body.data.backupCodes).toBeDefined();
        });
      });

      describe('POST /api/portal/auth/mfa/enable', () => {
        it('should return 400 for invalid MFA token', async () => {
          // First setup MFA
          await request(app)
            .post('/api/portal/auth/mfa/setup')
            .set('Authorization', `Bearer ${accessToken}`);

          const response = await request(app)
            .post('/api/portal/auth/mfa/enable')
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ token: '123456' })
            .expect(400);

          expect(response.body.success).toBe(false);
          expect(response.body.message).toBe('Invalid MFA token');
        });
      });

      describe('POST /api/portal/auth/mfa/disable', () => {
        it('should disable MFA successfully', async () => {
          const response = await request(app)
            .post('/api/portal/auth/mfa/disable')
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ password: 'SecurePass123!' })
            .expect(200);

          expect(response.body.success).toBe(true);
          expect(response.body.message).toBe('MFA disabled successfully');
        });

        it('should return 400 for incorrect password', async () => {
          const response = await request(app)
            .post('/api/portal/auth/mfa/disable')
            .set('Authorization', `Bearer ${accessToken}`)
            .send({ password: 'WrongPassword' })
            .expect(400);

          expect(response.body.success).toBe(false);
          expect(response.body.message).toBe('Invalid password');
        });
      });
    });
  });
});
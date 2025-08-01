import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { CustomerService, CreateCustomerData } from '../services/CustomerService';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { v4 as uuidv4 } from 'uuid';

describe('CustomerService', () => {
  let orm: MikroORM;
  let customerService: CustomerService;
  let testOrganization: Organization;

  beforeAll(async () => {
    orm = await MikroORM.init(config);
    
    // Create test organization using forked entity manager
    const em = orm.em.fork();
    testOrganization = em.create(Organization, {
      id: uuidv4(),
      name: 'Test Organization for Customer Service',
      created_at: new Date(),
      updated_at: new Date()
    });
    await em.persistAndFlush(testOrganization);
    
    customerService = new CustomerService(orm.em.fork());
  });

  afterAll(async () => {
    // Clean up test data using forked entity manager
    const em = orm.em.fork();
    
    // First delete all customers for this organization
    const customers = await em.find(Customer, { organization: testOrganization.id });
    if (customers.length > 0) {
      await em.removeAndFlush(customers);
    }
    
    // Then delete the organization
    const org = await em.findOne(Organization, { id: testOrganization.id });
    if (org) {
      await em.removeAndFlush(org);
    }
    await orm.close();
  });

  beforeEach(async () => {
    // Use a fresh entity manager for each test
    customerService = new CustomerService(orm.em.fork());
    
    // Clean up any existing customers to avoid conflicts
    const em = orm.em.fork();
    const existingCustomers = await em.find(Customer, { organization: testOrganization.id });
    if (existingCustomers.length > 0) {
      await em.removeAndFlush(existingCustomers);
    }
  });

  describe('createCustomer', () => {
    const validCustomerData: CreateCustomerData = {
      organizationId: '',
      contactName: 'John Doe',
      email: 'john.doe@example.com',
      phone: '+1-555-0123',
      billingAddress: {
        street1: '123 Main St',
        street2: 'Suite 100',
        city: 'New York',
        state: 'NY',
        postalCode: '10001',
        country: 'US'
      },
      companyName: 'Test Company',
      paymentTerms: 'Net 30',
      creditLimit: 10000,
      currency: 'USD'
    };

    beforeEach(() => {
      validCustomerData.organizationId = testOrganization.id;
    });

    it('should create a customer with valid data', async () => {
      const customer = await customerService.createCustomer(validCustomerData);

      expect(customer).toBeDefined();
      expect(customer.id).toBeDefined();
      expect(customer.customerNumber).toMatch(/^CUST-\d{3}$/);
      expect(customer.contactName).toBe(validCustomerData.contactName);
      expect(customer.email).toBe(validCustomerData.email);
      expect(customer.companyName).toBe(validCustomerData.companyName);
      expect(customer.billingAddress).toEqual(validCustomerData.billingAddress);
      expect(customer.paymentTerms).toBe(validCustomerData.paymentTerms);
      expect(customer.creditLimit).toBe(validCustomerData.creditLimit);
      expect(customer.currency).toBe(validCustomerData.currency);
      expect(customer.portalAccess).toBe(true);
      expect(customer.taxExempt).toBe(false);
    });

    it('should auto-generate sequential customer numbers', async () => {
      const customer1 = await customerService.createCustomer({
        ...validCustomerData,
        email: 'customer1@example.com'
      });

      const customer2 = await customerService.createCustomer({
        ...validCustomerData,
        email: 'customer2@example.com'
      });

      expect(customer1.customerNumber).toMatch(/^CUST-\d{3}$/);
      expect(customer2.customerNumber).toMatch(/^CUST-\d{3}$/);
      
      const num1 = parseInt(customer1.customerNumber.split('-')[1]);
      const num2 = parseInt(customer2.customerNumber.split('-')[1]);
      expect(num2).toBe(num1 + 1);
    });

    it('should throw error for invalid organization', async () => {
      const invalidData = {
        ...validCustomerData,
        organizationId: uuidv4()
      };

      await expect(customerService.createCustomer(invalidData))
        .rejects.toThrow('Organization not found');
    });

    it('should throw error for duplicate email within organization', async () => {
      await customerService.createCustomer(validCustomerData);

      await expect(customerService.createCustomer(validCustomerData))
        .rejects.toThrow('Customer with this email already exists in the organization');
    });

    it('should validate required fields', async () => {
      const invalidData = {
        organizationId: testOrganization.id,
        email: 'invalid-email'
      } as CreateCustomerData;

      await expect(customerService.createCustomer(invalidData))
        .rejects.toThrow('Validation failed');
    });

    it('should validate email format', async () => {
      const invalidData = {
        ...validCustomerData,
        email: 'invalid-email'
      };

      await expect(customerService.createCustomer(invalidData))
        .rejects.toThrow('Invalid email format');
    });

    it('should validate billing address', async () => {
      const invalidData = {
        ...validCustomerData,
        billingAddress: {
          street1: '',
          city: '',
          state: '',
          postalCode: '',
          country: ''
        }
      };

      await expect(customerService.createCustomer(invalidData))
        .rejects.toThrow('Validation failed');
    });
  });

  describe('getCustomerById', () => {
    let testCustomer: Customer;

    beforeEach(async () => {
      testCustomer = await customerService.createCustomer({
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
    });

    it('should return customer by ID', async () => {
      const customer = await customerService.getCustomerById(testCustomer.id);

      expect(customer).toBeDefined();
      expect(customer!.id).toBe(testCustomer.id);
      expect(customer!.contactName).toBe(testCustomer.contactName);
    });

    it('should return null for non-existent customer', async () => {
      const customer = await customerService.getCustomerById(uuidv4());
      expect(customer).toBeNull();
    });
  });

  describe('getCustomerByNumber', () => {
    let testCustomer: Customer;

    beforeEach(async () => {
      testCustomer = await customerService.createCustomer({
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
    });

    it('should return customer by number', async () => {
      const customer = await customerService.getCustomerByNumber(
        testOrganization.id,
        testCustomer.customerNumber
      );

      expect(customer).toBeDefined();
      expect(customer!.id).toBe(testCustomer.id);
      expect(customer!.customerNumber).toBe(testCustomer.customerNumber);
    });

    it('should return null for non-existent customer number', async () => {
      const customer = await customerService.getCustomerByNumber(
        testOrganization.id,
        'CUST-999'
      );
      expect(customer).toBeNull();
    });
  });

  describe('updateCustomer', () => {
    let testCustomer: Customer;

    beforeEach(async () => {
      testCustomer = await customerService.createCustomer({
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
    });

    it('should update customer data', async () => {
      const updatedCustomer = await customerService.updateCustomer({
        id: testCustomer.id,
        contactName: 'Updated Name',
        companyName: 'Updated Company',
        creditLimit: 15000
      });

      expect(updatedCustomer.contactName).toBe('Updated Name');
      expect(updatedCustomer.companyName).toBe('Updated Company');
      expect(updatedCustomer.creditLimit).toBe(15000);
      expect(updatedCustomer.email).toBe(testCustomer.email); // Unchanged
    });

    it('should throw error for non-existent customer', async () => {
      await expect(customerService.updateCustomer({
        id: uuidv4(),
        contactName: 'Updated Name'
      })).rejects.toThrow('Customer not found');
    });

    it('should validate email uniqueness on update', async () => {
      const customer2 = await customerService.createCustomer({
        organizationId: testOrganization.id,
        contactName: 'Customer 2',
        email: 'customer2@example.com',
        billingAddress: {
          street1: '123 Test St',
          city: 'Test City',
          state: 'TS',
          postalCode: '12345',
          country: 'US'
        }
      });

      await expect(customerService.updateCustomer({
        id: customer2.id,
        email: testCustomer.email
      })).rejects.toThrow('Customer with this email already exists in the organization');
    });
  });

  describe('searchCustomers', () => {
    beforeEach(async () => {
      // Create test customers
      await customerService.createCustomer({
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
      });

      await customerService.createCustomer({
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
      });
    });

    it('should return paginated results', async () => {
      const result = await customerService.searchCustomers(
        { organizationId: testOrganization.id },
        { page: 1, limit: 10 }
      );

      expect(result.data).toBeDefined();
      expect(result.total).toBeGreaterThan(0);
      expect(result.page).toBe(1);
      expect(result.limit).toBe(10);
      expect(result.totalPages).toBeGreaterThan(0);
    });

    it('should search by text across multiple fields', async () => {
      const result = await customerService.searchCustomers({
        organizationId: testOrganization.id,
        search: 'Alice'
      });

      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data.some(c => c.contactName.includes('Alice'))).toBe(true);
    });

    it('should filter by company name', async () => {
      const result = await customerService.searchCustomers({
        organizationId: testOrganization.id,
        companyName: 'Acme'
      });

      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data.every(c => c.companyName?.includes('Acme'))).toBe(true);
    });

    it('should filter by payment terms', async () => {
      const result = await customerService.searchCustomers({
        organizationId: testOrganization.id,
        paymentTerms: 'Net 15'
      });

      expect(result.data.length).toBeGreaterThan(0);
      expect(result.data.every(c => c.paymentTerms === 'Net 15')).toBe(true);
    });

    it('should sort results', async () => {
      const result = await customerService.searchCustomers(
        { organizationId: testOrganization.id },
        { sortBy: 'contactName', sortOrder: 'ASC' }
      );

      expect(result.data.length).toBeGreaterThan(1);
      expect(result.data[0].contactName <= result.data[1].contactName).toBe(true);
    });
  });

  describe('getCustomerBalance', () => {
    let testCustomer: Customer;

    beforeEach(async () => {
      testCustomer = await customerService.createCustomer({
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
    });

    it('should return customer balance information', async () => {
      const balance = await customerService.getCustomerBalance(testCustomer.id);

      expect(balance).toBeDefined();
      expect(balance.totalOutstanding).toBeDefined();
      expect(balance.overdueAmount).toBeDefined();
      expect(balance.currentAmount).toBeDefined();
      expect(balance.currency).toBe(testCustomer.currency);
    });

    it('should throw error for non-existent customer', async () => {
      await expect(customerService.getCustomerBalance(uuidv4()))
        .rejects.toThrow('Customer not found');
    });
  });

  describe('getCustomerStatistics', () => {
    it('should return customer statistics for organization', async () => {
      const stats = await customerService.getCustomerStatistics(testOrganization.id);

      expect(stats).toBeDefined();
      expect(stats.totalCustomers).toBeGreaterThanOrEqual(0);
      expect(stats.activeCustomers).toBeGreaterThanOrEqual(0);
      expect(stats.customersWithPortalAccess).toBeGreaterThanOrEqual(0);
      expect(stats.averageCreditLimit).toBeGreaterThanOrEqual(0);
      expect(Array.isArray(stats.topCurrencies)).toBe(true);
      expect(Array.isArray(stats.recentCustomers)).toBe(true);
    });
  });

  describe('validation methods', () => {
    it('should validate email formats correctly', async () => {
      const validEmails = [
        'test@example.com',
        'user.name@domain.co.uk',
        'user+tag@example.org'
      ];

      const invalidEmails = [
        'invalid-email',
        '@domain.com',
        'user@',
        'user@domain',
        ''
      ];

      for (let i = 0; i < validEmails.length; i++) {
        const email = validEmails[i];
        const data = {
          organizationId: testOrganization.id,
          contactName: 'Test',
          email: `test${i}-${email}`,
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        };

        await expect(customerService.createCustomer(data)).resolves.toBeDefined();
      }

      for (const email of invalidEmails) {
        const data = {
          organizationId: testOrganization.id,
          contactName: 'Test',
          email,
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        };

        if (email === '') {
          await expect(customerService.createCustomer(data))
            .rejects.toThrow('Email is required');
        } else {
          await expect(customerService.createCustomer(data))
            .rejects.toThrow('Invalid email format');
        }
      }
    });

    it('should validate currency codes', async () => {
      const validCurrencies = ['USD', 'EUR', 'GBP', 'CAD'];
      const invalidCurrencies = ['XXX', 'INVALID', '123'];

      for (let i = 0; i < validCurrencies.length; i++) {
        const currency = validCurrencies[i];
        const data = {
          organizationId: testOrganization.id,
          contactName: 'Test',
          email: `test-valid-${i}-${currency.toLowerCase()}@example.com`,
          currency,
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        };

        await expect(customerService.createCustomer(data)).resolves.toBeDefined();
      }

      for (let i = 0; i < invalidCurrencies.length; i++) {
        const currency = invalidCurrencies[i];
        const data = {
          organizationId: testOrganization.id,
          contactName: 'Test',
          email: `test-invalid-${i}-${currency.toLowerCase()}@example.com`,
          currency,
          billingAddress: {
            street1: '123 Test St',
            city: 'Test City',
            state: 'TS',
            postalCode: '12345',
            country: 'US'
          }
        };

        await expect(customerService.createCustomer(data))
          .rejects.toThrow('Invalid currency code');
      }
    });
  });
});
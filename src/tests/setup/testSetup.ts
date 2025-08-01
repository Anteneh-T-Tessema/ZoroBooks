import { MikroORM } from '@mikro-orm/core';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';
import { TsMorphMetadataProvider } from '@mikro-orm/reflection';
import { Migrator } from '@mikro-orm/migrations';
import { SeedManager } from '@mikro-orm/seeder';

export interface TestDatabase {
  orm: MikroORM;
  cleanup: () => Promise<void>;
}

export class TestSetup {
  private static testDatabases: Map<string, TestDatabase> = new Map();

  static async createTestDatabase(testName: string): Promise<TestDatabase> {
    const dbName = `test_${testName}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const orm = await MikroORM.init({
      entities: ['./src/entities/**/*.ts'],
      driver: PostgreSqlDriver,
      dbName,
      host: process.env.TEST_DB_HOST || 'localhost',
      port: parseInt(process.env.TEST_DB_PORT || '5432'),
      user: process.env.TEST_DB_USER || 'postgres',
      password: process.env.TEST_DB_PASSWORD || 'password',
      debug: false,
      allowGlobalContext: true,
      metadataProvider: TsMorphMetadataProvider,
      extensions: [Migrator, SeedManager],
      migrations: {
        path: './src/migrations',
        transactional: true,
        allOrNothing: true
      },
      seeder: {
        path: './src/seeders',
        defaultSeeder: 'TestSeeder'
      }
    });

    // Run migrations
    const migrator = orm.getMigrator();
    await migrator.up();

    const testDb: TestDatabase = {
      orm,
      cleanup: async () => {
        await orm.close();
        // Drop test database
        const adminOrm = await MikroORM.init({
          driver: PostgreSqlDriver,
          dbName: 'postgres',
          host: process.env.TEST_DB_HOST || 'localhost',
          port: parseInt(process.env.TEST_DB_PORT || '5432'),
          user: process.env.TEST_DB_USER || 'postgres',
          password: process.env.TEST_DB_PASSWORD || 'password',
          entities: []
        });
        
        await adminOrm.em.getConnection().execute(`DROP DATABASE IF EXISTS "${dbName}"`);
        await adminOrm.close();
      }
    };

    this.testDatabases.set(testName, testDb);
    return testDb;
  }

  static async cleanupTestDatabase(testName: string): Promise<void> {
    const testDb = this.testDatabases.get(testName);
    if (testDb) {
      await testDb.cleanup();
      this.testDatabases.delete(testName);
    }
  }

  static async cleanupAllTestDatabases(): Promise<void> {
    const cleanupPromises = Array.from(this.testDatabases.keys()).map(testName =>
      this.cleanupTestDatabase(testName)
    );
    await Promise.all(cleanupPromises);
  }

  static createMockRequest(overrides: any = {}): any {
    return {
      user: {
        id: 'test-user-id',
        organizationId: 'test-org-id',
        email: 'test@example.com'
      },
      params: {},
      query: {},
      body: {},
      headers: {
        'content-type': 'application/json',
        'authorization': 'Bearer test-token'
      },
      ...overrides
    };
  }

  static createMockResponse(): any {
    const res: any = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      setHeader: jest.fn().mockReturnThis(),
      cookie: jest.fn().mockReturnThis(),
      redirect: jest.fn().mockReturnThis()
    };
    return res;
  }

  static async seedTestData(orm: MikroORM): Promise<{
    customers: any[];
    invoices: any[];
    payments: any[];
  }> {
    const em = orm.em.fork();
    
    // Create test customers
    const customers = [];
    for (let i = 1; i <= 5; i++) {
      const customer = em.create('Customer', {
        organizationId: 'test-org-id',
        customerNumber: `TEST-CUST-${i.toString().padStart(3, '0')}`,
        companyName: `Test Company ${i}`,
        contactName: `Contact Person ${i}`,
        email: `customer${i}@test.com`,
        phone: `555-000-${i.toString().padStart(4, '0')}`,
        billingAddress: {
          street1: `${i}00 Test Street`,
          city: 'Test City',
          state: 'TS',
          postalCode: `1000${i}`,
          country: 'US'
        },
        paymentTerms: 'Net 30',
        currency: 'USD',
        portalAccess: true
      });
      customers.push(customer);
    }

    await em.persistAndFlush(customers);

    // Create test invoices
    const invoices = [];
    const statuses = ['DRAFT', 'SENT', 'VIEWED', 'PAID', 'PARTIALLY_PAID', 'OVERDUE'];
    
    for (let i = 1; i <= 20; i++) {
      const customer = customers[Math.floor(Math.random() * customers.length)];
      const status = statuses[Math.floor(Math.random() * statuses.length)];
      
      const issueDate = new Date();
      issueDate.setDate(issueDate.getDate() - Math.floor(Math.random() * 90));
      
      const dueDate = new Date(issueDate);
      dueDate.setDate(dueDate.getDate() + 30);

      const subtotal = Math.floor(Math.random() * 5000) + 500;
      const taxAmount = subtotal * 0.08;
      const total = subtotal + taxAmount;

      const invoice = em.create('Invoice', {
        organizationId: 'test-org-id',
        invoiceNumber: `TEST-INV-${i.toString().padStart(4, '0')}`,
        customerId: customer.id,
        status,
        issueDate,
        dueDate,
        subtotal,
        taxAmount,
        total,
        currency: 'USD',
        paymentTerms: 'Net 30',
        notes: `Test invoice ${i}`
      });

      invoices.push(invoice);
    }

    await em.persistAndFlush(invoices);

    // Create test payments for paid invoices
    const payments = [];
    const paidInvoices = invoices.filter(inv => inv.status === 'PAID' || inv.status === 'PARTIALLY_PAID');

    for (const invoice of paidInvoices) {
      const isPartiallyPaid = invoice.status === 'PARTIALLY_PAID';
      const paymentAmount = isPartiallyPaid ? 
        Math.floor(invoice.total * (0.3 + Math.random() * 0.4)) :
        invoice.total;

      const processedAt = new Date(invoice.issueDate);
      processedAt.setDate(processedAt.getDate() + Math.floor(Math.random() * 30));

      const payment = em.create('Payment', {
        invoiceId: invoice.id,
        customerId: invoice.customerId,
        organizationId: 'test-org-id',
        amount: paymentAmount,
        currency: 'USD',
        paymentMethod: {
          type: 'CREDIT_CARD',
          last4: '1234',
          brand: 'Visa',
          expiryMonth: 12,
          expiryYear: 2025
        },
        paymentProcessor: 'stripe',
        processorTransactionId: `test_txn_${Math.random().toString(36).substr(2, 9)}`,
        status: 'COMPLETED',
        processedAt
      });

      payments.push(payment);
    }

    await em.persistAndFlush(payments);

    return { customers, invoices, payments };
  }
}

// Global test setup
beforeAll(async () => {
  // Set test environment
  process.env.NODE_ENV = 'test';
  
  // Increase timeout for database operations
  jest.setTimeout(30000);
});

afterAll(async () => {
  // Cleanup all test databases
  await TestSetup.cleanupAllTestDatabases();
});

export { TestSetup };
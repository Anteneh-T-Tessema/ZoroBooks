import { MikroORM } from '@mikro-orm/core';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import * as path from 'path';

export class TestDatabase {
  private static instance: TestDatabase;
  private container?: StartedPostgreSqlContainer;
  private orm?: MikroORM;

  private constructor() {}

  static getInstance(): TestDatabase {
    if (!TestDatabase.instance) {
      TestDatabase.instance = new TestDatabase();
    }
    return TestDatabase.instance;
  }

  async start(): Promise<void> {
    if (this.container) {
      return; // Already started
    }

    console.log('🐳 Starting PostgreSQL test container...');
    
    this.container = await new PostgreSqlContainer('postgres:15')
      .withDatabase('aria_test')
      .withUsername('test_user')
      .withPassword('test_password')
      .withExposedPorts(5432)
      .start();

    console.log(`✅ PostgreSQL container started on port ${this.container.getMappedPort(5432)}`);
  }

  async initializeORM(): Promise<MikroORM> {
    if (!this.container) {
      throw new Error('Database container not started');
    }

    if (this.orm) {
      return this.orm;
    }

    const config = {
      driver: PostgreSqlDriver,
      host: this.container.getHost(),
      port: this.container.getMappedPort(5432),
      user: this.container.getUsername(),
      password: this.container.getPassword(),
      dbName: this.container.getDatabase(),
      entities: [path.join(__dirname, '../../models/**/*.ts')],
      migrations: {
        path: path.join(__dirname, '../../migrations'),
        pathTs: path.join(__dirname, '../../migrations'),
      },
      debug: false,
      allowGlobalContext: true, // For testing
    };

    this.orm = await MikroORM.init(config);

    // Run migrations
    const migrator = this.orm.getMigrator();
    await migrator.up();

    console.log('✅ Test database ORM initialized and migrations applied');
    
    return this.orm;
  }

  async seedTestData(): Promise<void> {
    if (!this.orm) {
      throw new Error('ORM not initialized');
    }

    const em = this.orm.em.fork();

    // Import models dynamically to avoid circular dependencies
    const { Organization } = await import('../../models/Organization');
    const { User } = await import('../../models/User');
    const { ChartOfAccount, AccountType, NormalBalance } = await import('../../models/ChartOfAccount');
    const { BankConnection } = await import('../../models/BankConnection');

    // Create test organization
    const testOrg = em.create(Organization, {
      id: 'test-org-123',
      name: 'Test Organization',
      created_at: new Date(),
      updated_at: new Date()
    });

    // Create test user
    const testUser = em.create(User, {
      id: 'test-user-123',
      email: 'test@example.com',
      password_hash: 'hashed_password',
      role: 'admin',
      organization: testOrg,
      created_at: new Date(),
      updated_at: new Date()
    });

    // Create test chart of accounts
    const cashAccount = em.create(ChartOfAccount, {
      id: 'acc-cash-001',
      organization: testOrg,
      account_name: 'Cash',
      account_type: AccountType.ASSET,
      account_code: '1000',
      normal_balance: NormalBalance.DEBIT,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    });

    const revenueAccount = em.create(ChartOfAccount, {
      id: 'acc-revenue-001',
      organization: testOrg,
      account_name: 'Service Revenue',
      account_type: AccountType.REVENUE,
      account_code: '4000',
      normal_balance: NormalBalance.CREDIT,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    });

    const expenseAccount = em.create(ChartOfAccount, {
      id: 'acc-expense-001',
      organization: testOrg,
      account_name: 'Office Supplies',
      account_type: AccountType.EXPENSE,
      account_code: '5000',
      normal_balance: NormalBalance.DEBIT,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    });

    // Create test bank connection
    const bankConnection = em.create(BankConnection, {
      id: 'bank-conn-001',
      organization: testOrg,
      plaid_access_token: 'encrypted_test_token',
      plaid_item_id: 'test_item_id',
      bank_name: 'Test Bank',
      account_name: 'Test Checking',
      account_type: 'depository',
      last_sync: new Date(),
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    });

    await em.persistAndFlush([testOrg, testUser, cashAccount, revenueAccount, expenseAccount, bankConnection]);

    console.log('✅ Test data seeded successfully');
  }

  async cleanup(): Promise<void> {
    if (this.orm) {
      await this.orm.close();
      this.orm = undefined;
    }

    if (this.container) {
      await this.container.stop();
      this.container = undefined;
    }

    console.log('🧹 Test database cleaned up');
  }

  getORM(): MikroORM {
    if (!this.orm) {
      throw new Error('ORM not initialized');
    }
    return this.orm;
  }

  getConnectionConfig() {
    if (!this.container) {
      throw new Error('Database container not started');
    }

    return {
      host: this.container.getHost(),
      port: this.container.getMappedPort(5432),
      user: this.container.getUsername(),
      password: this.container.getPassword(),
      database: this.container.getDatabase()
    };
  }
}

// Global test database instance
export const testDatabase = TestDatabase.getInstance();
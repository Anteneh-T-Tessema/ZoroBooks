import { MikroORM } from '@mikro-orm/core';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';
import { AccountService, CreateAccountData } from '../AccountService';
import { ChartOfAccount, AccountType, NormalBalance, Organization } from '../../models';

describe('AccountService', () => {
  let orm: MikroORM<PostgreSqlDriver>;
  let accountService: AccountService;
  let testOrganization: Organization;

  beforeAll(async () => {
    orm = await MikroORM.init({
      entities: [Organization, ChartOfAccount],
      dbName: 'test_aria_finance',
      driver: PostgreSqlDriver,
      host: 'localhost',
      port: 5432,
      user: 'postgres',
      password: '',
      debug: false,
    });

    await orm.getSchemaGenerator().refreshDatabase();
    accountService = new AccountService(orm.em.fork());
  });

  beforeEach(async () => {
    await orm.getSchemaGenerator().clearDatabase();
    
    // Create test organization
    testOrganization = orm.em.create(Organization, {
      id: 'test-org-1',
      name: 'Test Organization',
      created_at: new Date(),
      updated_at: new Date()
    });
    await orm.em.persistAndFlush(testOrganization);
  });

  afterAll(async () => {
    await orm.close();
  });

  describe('createDefaultChartOfAccounts', () => {
    it('should create default chart of accounts for general business', async () => {
      const accounts = await accountService.createDefaultChartOfAccounts(testOrganization.id, 'general');
      
      expect(accounts.length).toBeGreaterThan(0);
      
      // Check that all account types are represented
      const accountTypes = new Set(accounts.map(a => a.account_type));
      expect(accountTypes).toContain(AccountType.ASSET);
      expect(accountTypes).toContain(AccountType.LIABILITY);
      expect(accountTypes).toContain(AccountType.EQUITY);
      expect(accountTypes).toContain(AccountType.REVENUE);
      expect(accountTypes).toContain(AccountType.EXPENSE);
      
      // Check that parent-child relationships are set correctly
      const cashAccount = accounts.find(a => a.account_name === 'Cash');
      const currentAssetsAccount = accounts.find(a => a.account_name === 'Current Assets');
      expect(cashAccount?.parent_account?.id).toBe(currentAssetsAccount?.id);
      
      // Check account levels
      expect(currentAssetsAccount?.account_level).toBe(1);
      expect(cashAccount?.account_level).toBe(2);
    });

    it('should create accounts with proper normal balances', async () => {
      const accounts = await accountService.createDefaultChartOfAccounts(testOrganization.id);
      
      const assetAccount = accounts.find(a => a.account_type === AccountType.ASSET);
      const liabilityAccount = accounts.find(a => a.account_type === AccountType.LIABILITY);
      const equityAccount = accounts.find(a => a.account_type === AccountType.EQUITY);
      const revenueAccount = accounts.find(a => a.account_type === AccountType.REVENUE);
      const expenseAccount = accounts.find(a => a.account_type === AccountType.EXPENSE);
      
      expect(assetAccount?.normal_balance).toBe(NormalBalance.DEBIT);
      expect(liabilityAccount?.normal_balance).toBe(NormalBalance.CREDIT);
      expect(equityAccount?.normal_balance).toBe(NormalBalance.CREDIT);
      expect(revenueAccount?.normal_balance).toBe(NormalBalance.CREDIT);
      expect(expenseAccount?.normal_balance).toBe(NormalBalance.DEBIT);
    });

    it('should assign unique account numbers', async () => {
      const accounts = await accountService.createDefaultChartOfAccounts(testOrganization.id);
      
      const accountNumbers = accounts.map(a => a.account_number).filter(Boolean);
      const uniqueNumbers = new Set(accountNumbers);
      
      expect(accountNumbers.length).toBe(uniqueNumbers.size);
    });
  });

  describe('addAccount', () => {
    beforeEach(async () => {
      // Create some base accounts for testing
      await accountService.createDefaultChartOfAccounts(testOrganization.id);
    });

    it('should add a new account successfully', async () => {
      const accountData: CreateAccountData = {
        account_name: 'Test Account',
        account_type: AccountType.ASSET,
        account_code: 'TEST001',
        normal_balance: NormalBalance.DEBIT
      };

      const account = await accountService.addAccount(testOrganization.id, accountData);
      
      expect(account.account_name).toBe('Test Account');
      expect(account.account_type).toBe(AccountType.ASSET);
      expect(account.account_code).toBe('TEST001');
      expect(account.normal_balance).toBe(NormalBalance.DEBIT);
      expect(account.is_active).toBe(true);
      expect(account.account_level).toBe(1);
    });

    it('should generate account number if not provided', async () => {
      const accountData: CreateAccountData = {
        account_name: 'Auto Number Account',
        account_type: AccountType.ASSET,
        normal_balance: NormalBalance.DEBIT
      };

      const account = await accountService.addAccount(testOrganization.id, accountData);
      
      expect(account.account_number).toBeDefined();
      expect(account.account_number).toMatch(/^1\d{3}$/); // Asset accounts start with 1
    });

    it('should set parent account and calculate level correctly', async () => {
      // First create a parent account
      const parentAccountData: CreateAccountData = {
        account_name: 'Parent Account',
        account_type: AccountType.ASSET,
        normal_balance: NormalBalance.DEBIT
      };
      const parentAccount = await accountService.addAccount(testOrganization.id, parentAccountData);

      // Then create a child account
      const childAccountData: CreateAccountData = {
        account_name: 'Child Account',
        account_type: AccountType.ASSET,
        parent_account_id: parentAccount.id,
        normal_balance: NormalBalance.DEBIT
      };
      const childAccount = await accountService.addAccount(testOrganization.id, childAccountData);

      expect(childAccount.parent_account?.id).toBe(parentAccount.id);
      expect(childAccount.account_level).toBe(parentAccount.account_level + 1);
    });

    it('should throw error for duplicate account number', async () => {
      const accountData1: CreateAccountData = {
        account_name: 'Account 1',
        account_type: AccountType.ASSET,
        account_number: 'DUPLICATE',
        normal_balance: NormalBalance.DEBIT
      };

      const accountData2: CreateAccountData = {
        account_name: 'Account 2',
        account_type: AccountType.ASSET,
        account_number: 'DUPLICATE',
        normal_balance: NormalBalance.DEBIT
      };

      await accountService.addAccount(testOrganization.id, accountData1);
      
      await expect(accountService.addAccount(testOrganization.id, accountData2))
        .rejects.toThrow('Account number DUPLICATE already exists');
    });

    it('should throw error for invalid parent account', async () => {
      const accountData: CreateAccountData = {
        account_name: 'Invalid Parent Account',
        account_type: AccountType.ASSET,
        parent_account_id: 'non-existent-id',
        normal_balance: NormalBalance.DEBIT
      };

      await expect(accountService.addAccount(testOrganization.id, accountData))
        .rejects.toThrow();
    });

    it('should throw error for parent account of different type', async () => {
      // Create a liability account
      const liabilityAccountData: CreateAccountData = {
        account_name: 'Liability Account',
        account_type: AccountType.LIABILITY,
        normal_balance: NormalBalance.CREDIT
      };
      const liabilityAccount = await accountService.addAccount(testOrganization.id, liabilityAccountData);

      // Try to create an asset account with liability parent
      const assetAccountData: CreateAccountData = {
        account_name: 'Asset Account',
        account_type: AccountType.ASSET,
        parent_account_id: liabilityAccount.id,
        normal_balance: NormalBalance.DEBIT
      };

      await expect(accountService.addAccount(testOrganization.id, assetAccountData))
        .rejects.toThrow('Parent account must be of the same type');
    });
  });

  describe('deactivateAccount', () => {
    let testAccount: ChartOfAccount;

    beforeEach(async () => {
      const accountData: CreateAccountData = {
        account_name: 'Test Deactivate Account',
        account_type: AccountType.ASSET,
        normal_balance: NormalBalance.DEBIT
      };
      testAccount = await accountService.addAccount(testOrganization.id, accountData);
    });

    it('should deactivate account when it has transactions', async () => {
      // Mock hasExistingTransactions to return true
      jest.spyOn(accountService as any, 'hasExistingTransactions').mockResolvedValue(true);

      const result = await accountService.deactivateAccount(testAccount.id);
      
      expect(result.is_active).toBe(false);
      expect(result.id).toBe(testAccount.id); // Account still exists
    });

    it('should delete account when it has no transactions', async () => {
      // Mock hasExistingTransactions to return false
      jest.spyOn(accountService as any, 'hasExistingTransactions').mockResolvedValue(false);

      await accountService.deactivateAccount(testAccount.id);
      
      // Account should be deleted
      const deletedAccount = await orm.em.findOne(ChartOfAccount, { id: testAccount.id });
      expect(deletedAccount).toBeNull();
    });
  });

  describe('getAccountsByOrganization', () => {
    beforeEach(async () => {
      await accountService.createDefaultChartOfAccounts(testOrganization.id);
    });

    it('should return accounts organized by type', async () => {
      const accountsByType = await accountService.getAccountsByOrganization(testOrganization.id);
      
      expect(accountsByType[AccountType.ASSET]).toBeDefined();
      expect(accountsByType[AccountType.LIABILITY]).toBeDefined();
      expect(accountsByType[AccountType.EQUITY]).toBeDefined();
      expect(accountsByType[AccountType.REVENUE]).toBeDefined();
      expect(accountsByType[AccountType.EXPENSE]).toBeDefined();
      
      expect(accountsByType[AccountType.ASSET].length).toBeGreaterThan(0);
      expect(accountsByType[AccountType.LIABILITY].length).toBeGreaterThan(0);
      expect(accountsByType[AccountType.EQUITY].length).toBeGreaterThan(0);
      expect(accountsByType[AccountType.REVENUE].length).toBeGreaterThan(0);
      expect(accountsByType[AccountType.EXPENSE].length).toBeGreaterThan(0);
    });

    it('should return accounts sorted by account number', async () => {
      const accountsByType = await accountService.getAccountsByOrganization(testOrganization.id);
      
      // Check that asset accounts are sorted by account number
      const assetAccounts = accountsByType[AccountType.ASSET];
      for (let i = 1; i < assetAccounts.length; i++) {
        const prev = assetAccounts[i - 1].account_number || '';
        const curr = assetAccounts[i].account_number || '';
        expect(prev.localeCompare(curr)).toBeLessThanOrEqual(0);
      }
    });
  });

  describe('updateAccount', () => {
    let testAccount: ChartOfAccount;

    beforeEach(async () => {
      const accountData: CreateAccountData = {
        account_name: 'Test Update Account',
        account_type: AccountType.ASSET,
        normal_balance: NormalBalance.DEBIT
      };
      testAccount = await accountService.addAccount(testOrganization.id, accountData);
    });

    it('should update account name successfully', async () => {
      const updatedAccount = await accountService.updateAccount(testAccount.id, {
        account_name: 'Updated Account Name'
      });
      
      expect(updatedAccount.account_name).toBe('Updated Account Name');
      expect(updatedAccount.updated_at.getTime()).toBeGreaterThan(testAccount.updated_at.getTime());
    });

    it('should prevent changing account type when account has transactions', async () => {
      // Mock hasExistingTransactions to return true
      jest.spyOn(accountService as any, 'hasExistingTransactions').mockResolvedValue(true);

      await expect(accountService.updateAccount(testAccount.id, {
        account_type: AccountType.LIABILITY
      })).rejects.toThrow('Cannot change account type for accounts with existing transactions');
    });

    it('should prevent changing normal balance when account has transactions', async () => {
      // Mock hasExistingTransactions to return true
      jest.spyOn(accountService as any, 'hasExistingTransactions').mockResolvedValue(true);

      await expect(accountService.updateAccount(testAccount.id, {
        normal_balance: NormalBalance.CREDIT
      })).rejects.toThrow('Cannot change normal balance for accounts with existing transactions');
    });
  });

  describe('validateAccountStructure', () => {
    it('should validate account structure successfully', async () => {
      await accountService.createDefaultChartOfAccounts(testOrganization.id);
      
      const validation = await accountService.validateAccountStructure(testOrganization.id);
      
      expect(validation.isValid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    it('should detect duplicate account numbers', async () => {
      // Create accounts with duplicate numbers manually
      const account1 = orm.em.create(ChartOfAccount, {
        id: 'test-1',
        organization: testOrganization,
        account_name: 'Account 1',
        account_type: AccountType.ASSET,
        account_number: 'DUPLICATE',
        normal_balance: NormalBalance.DEBIT,
        account_level: 1,
        is_active: true,
        created_at: new Date(),
        updated_at: new Date()
      });

      const account2 = orm.em.create(ChartOfAccount, {
        id: 'test-2',
        organization: testOrganization,
        account_name: 'Account 2',
        account_type: AccountType.ASSET,
        account_number: 'DUPLICATE',
        normal_balance: NormalBalance.DEBIT,
        account_level: 1,
        is_active: true,
        created_at: new Date(),
        updated_at: new Date()
      });

      await orm.em.persistAndFlush([account1, account2]);
      
      const validation = await accountService.validateAccountStructure(testOrganization.id);
      
      expect(validation.isValid).toBe(false);
      expect(validation.errors).toContain('Duplicate account numbers found: DUPLICATE');
    });
  });

  describe('getAccountHierarchy', () => {
    beforeEach(async () => {
      await accountService.createDefaultChartOfAccounts(testOrganization.id);
    });

    it('should return accounts in hierarchical order', async () => {
      const hierarchy = await accountService.getAccountHierarchy(testOrganization.id);
      
      expect(hierarchy.length).toBeGreaterThan(0);
      
      // Check that accounts are ordered by type, level, and number
      for (let i = 1; i < hierarchy.length; i++) {
        const prev = hierarchy[i - 1];
        const curr = hierarchy[i];
        
        // Same type accounts should be ordered by level then number
        if (prev.account_type === curr.account_type) {
          if (prev.account_level === curr.account_level) {
            const prevNum = prev.account_number || '';
            const currNum = curr.account_number || '';
            expect(prevNum.localeCompare(currNum)).toBeLessThanOrEqual(0);
          } else {
            expect(prev.account_level).toBeLessThanOrEqual(curr.account_level);
          }
        }
      }
    });
  });
});
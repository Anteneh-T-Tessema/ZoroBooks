import { EntityManager } from '@mikro-orm/core';
import { ChartOfAccount, AccountType, NormalBalance, Organization } from '../models';

export interface CreateAccountData {
  account_name: string;
  account_type: AccountType;
  account_code?: string;
  account_number?: string;
  parent_account_id?: string;
  normal_balance: NormalBalance;
}

export interface DefaultAccountTemplate {
  account_name: string;
  account_type: AccountType;
  account_number: string;
  normal_balance: NormalBalance;
  account_level: number;
  parent_account_number?: string;
}

export class AccountService {
  constructor(private em: EntityManager) {}

  /**
   * Creates default Chart of Accounts based on business type
   */
  async createDefaultChartOfAccounts(organizationId: string, businessType: string = 'general'): Promise<ChartOfAccount[]> {
    const organization = await this.em.findOneOrFail(Organization, { id: organizationId });
    const templates = this.getDefaultAccountTemplates(businessType);
    
    const accounts: ChartOfAccount[] = [];
    const accountMap = new Map<string, ChartOfAccount>();

    // First pass: Create all accounts without parent relationships
    for (const template of templates) {
      const account = this.em.create(ChartOfAccount, {
        id: this.generateId(),
        organization,
        account_name: template.account_name,
        account_type: template.account_type,
        account_number: template.account_number,
        normal_balance: template.normal_balance,
        account_level: template.account_level,
        is_active: true,
        created_at: new Date(),
        updated_at: new Date()
      });

      accounts.push(account);
      accountMap.set(template.account_number, account);
    }

    // Second pass: Set parent relationships
    for (let i = 0; i < templates.length; i++) {
      const template = templates[i];
      if (template.parent_account_number) {
        const parentAccount = accountMap.get(template.parent_account_number);
        if (parentAccount) {
          accounts[i].parent_account = parentAccount;
        }
      }
    }

    await this.em.persistAndFlush(accounts);
    return accounts;
  }

  /**
   * Adds a new account to the Chart of Accounts
   */
  async addAccount(organizationId: string, accountData: CreateAccountData): Promise<ChartOfAccount> {
    const organization = await this.em.findOneOrFail(Organization, { id: organizationId });
    
    // Validate account structure
    await this.validateAccountData(organizationId, accountData);

    // Generate account number if not provided
    if (!accountData.account_number) {
      accountData.account_number = await this.generateAccountNumber(organizationId, accountData.account_type);
    }

    // Determine account level
    let accountLevel = 1;
    let parentAccount: ChartOfAccount | null = null;
    
    if (accountData.parent_account_id) {
      parentAccount = await this.em.findOneOrFail(ChartOfAccount, { 
        id: accountData.parent_account_id,
        organization: { id: organizationId }
      });
      accountLevel = parentAccount.account_level + 1;
    }

    const account = this.em.create(ChartOfAccount, {
      id: this.generateId(),
      organization,
      account_name: accountData.account_name,
      account_type: accountData.account_type,
      account_code: accountData.account_code,
      account_number: accountData.account_number,
      parent_account: parentAccount,
      normal_balance: accountData.normal_balance,
      account_level: accountLevel,
      is_active: true,
      created_at: new Date(),
      updated_at: new Date()
    });

    await this.em.persistAndFlush(account);
    return account;
  }

  /**
   * Deactivates an account instead of deleting it to preserve historical data
   */
  async deactivateAccount(accountId: string): Promise<ChartOfAccount> {
    const account = await this.em.findOneOrFail(ChartOfAccount, { id: accountId });
    
    // Check if account has transactions
    const hasTransactions = await this.hasExistingTransactions(accountId);
    if (hasTransactions) {
      // Deactivate instead of delete
      account.is_active = false;
      account.updated_at = new Date();
      await this.em.persistAndFlush(account);
      return account;
    } else {
      // Can safely delete if no transactions
      await this.em.removeAndFlush(account);
      return account;
    }
  }

  /**
   * Gets all accounts for an organization, organized by type
   */
  async getAccountsByOrganization(organizationId: string): Promise<Record<AccountType, ChartOfAccount[]>> {
    const accounts = await this.em.find(ChartOfAccount, 
      { organization: { id: organizationId } },
      { orderBy: { account_type: 'ASC', account_number: 'ASC' } }
    );

    const accountsByType: Record<AccountType, ChartOfAccount[]> = {
      [AccountType.ASSET]: [],
      [AccountType.LIABILITY]: [],
      [AccountType.EQUITY]: [],
      [AccountType.REVENUE]: [],
      [AccountType.EXPENSE]: []
    };

    accounts.forEach(account => {
      accountsByType[account.account_type].push(account);
    });

    return accountsByType;
  }

  /**
   * Updates an existing account while preserving historical integrity
   */
  async updateAccount(accountId: string, updateData: Partial<CreateAccountData>): Promise<ChartOfAccount> {
    const account = await this.em.findOneOrFail(ChartOfAccount, { id: accountId });
    
    // Validate that critical fields aren't changed if account has transactions
    const hasTransactions = await this.hasExistingTransactions(accountId);
    if (hasTransactions) {
      if (updateData.account_type && updateData.account_type !== account.account_type) {
        throw new Error('Cannot change account type for accounts with existing transactions');
      }
      if (updateData.normal_balance && updateData.normal_balance !== account.normal_balance) {
        throw new Error('Cannot change normal balance for accounts with existing transactions');
      }
    }

    // Update allowed fields
    if (updateData.account_name) account.account_name = updateData.account_name;
    if (updateData.account_code) account.account_code = updateData.account_code;
    if (updateData.account_number) account.account_number = updateData.account_number;
    
    account.updated_at = new Date();
    await this.em.persistAndFlush(account);
    
    return account;
  }

  /**
   * Validates account structure and business rules
   */
  async validateAccountStructure(organizationId: string): Promise<{ isValid: boolean; errors: string[] }> {
    const accounts = await this.em.find(ChartOfAccount, { organization: { id: organizationId } });
    const errors: string[] = [];

    // Check for circular references in parent-child relationships
    for (const account of accounts) {
      if (await this.hasCircularReference(account)) {
        errors.push(`Circular reference detected for account: ${account.account_name}`);
      }
    }

    // Check for duplicate account numbers
    const accountNumbers = accounts.map(a => a.account_number).filter(Boolean);
    const duplicates = accountNumbers.filter((num, index) => accountNumbers.indexOf(num) !== index);
    if (duplicates.length > 0) {
      errors.push(`Duplicate account numbers found: ${duplicates.join(', ')}`);
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Gets account hierarchy for display purposes
   */
  async getAccountHierarchy(organizationId: string): Promise<ChartOfAccount[]> {
    const accounts = await this.em.find(ChartOfAccount, 
      { organization: { id: organizationId } },
      { 
        populate: ['parent_account'],
        orderBy: { account_type: 'ASC', account_level: 'ASC', account_number: 'ASC' }
      }
    );

    return accounts;
  }

  // Private helper methods

  private async validateAccountData(organizationId: string, accountData: CreateAccountData): Promise<void> {
    // Validate account number uniqueness if provided
    if (accountData.account_number) {
      const existingAccount = await this.em.findOne(ChartOfAccount, {
        organization: { id: organizationId },
        account_number: accountData.account_number
      });
      if (existingAccount) {
        throw new Error(`Account number ${accountData.account_number} already exists`);
      }
    }

    // Validate parent account exists and is of compatible type
    if (accountData.parent_account_id) {
      const parentAccount = await this.em.findOne(ChartOfAccount, {
        id: accountData.parent_account_id,
        organization: { id: organizationId }
      });
      if (!parentAccount) {
        throw new Error('Parent account not found');
      }
      if (parentAccount.account_type !== accountData.account_type) {
        throw new Error('Parent account must be of the same type');
      }
    }

    // Validate normal balance matches account type conventions
    const expectedNormalBalance = this.getExpectedNormalBalance(accountData.account_type);
    if (accountData.normal_balance !== expectedNormalBalance) {
      console.warn(`Account type ${accountData.account_type} typically has ${expectedNormalBalance} normal balance, but ${accountData.normal_balance} was specified`);
    }
  }

  private async generateAccountNumber(organizationId: string, accountType: AccountType): Promise<string> {
    const typePrefix = this.getAccountTypePrefix(accountType);
    
    // Find the highest existing account number for this type
    const existingAccounts = await this.em.find(ChartOfAccount, {
      organization: { id: organizationId },
      account_type: accountType,
      account_number: { $like: `${typePrefix}%` }
    }, { orderBy: { account_number: 'DESC' }, limit: 1 });

    let nextNumber = 1;
    if (existingAccounts.length > 0) {
      const lastNumber = existingAccounts[0].account_number;
      if (lastNumber) {
        const numericPart = parseInt(lastNumber.substring(typePrefix.length));
        nextNumber = numericPart + 1;
      }
    }

    return `${typePrefix}${nextNumber.toString().padStart(3, '0')}`;
  }

  private getAccountTypePrefix(accountType: AccountType): string {
    const prefixes = {
      [AccountType.ASSET]: '1',
      [AccountType.LIABILITY]: '2',
      [AccountType.EQUITY]: '3',
      [AccountType.REVENUE]: '4',
      [AccountType.EXPENSE]: '5'
    };
    return prefixes[accountType];
  }

  private getExpectedNormalBalance(accountType: AccountType): NormalBalance {
    const normalBalances = {
      [AccountType.ASSET]: NormalBalance.DEBIT,
      [AccountType.LIABILITY]: NormalBalance.CREDIT,
      [AccountType.EQUITY]: NormalBalance.CREDIT,
      [AccountType.REVENUE]: NormalBalance.CREDIT,
      [AccountType.EXPENSE]: NormalBalance.DEBIT
    };
    return normalBalances[accountType];
  }

  private async hasExistingTransactions(accountId: string): Promise<boolean> {
    // This would check GeneralLedgerLine table for transactions
    // For now, return false as we haven't implemented the full transaction system yet
    const count = await this.em.count('GeneralLedgerLine', { account: { id: accountId } });
    return count > 0;
  }

  private async hasCircularReference(account: ChartOfAccount, visited: Set<string> = new Set()): Promise<boolean> {
    if (visited.has(account.id)) {
      return true;
    }

    if (!account.parent_account) {
      return false;
    }

    visited.add(account.id);
    await this.em.populate(account, ['parent_account']);
    return this.hasCircularReference(account.parent_account, visited);
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }

  private getDefaultAccountTemplates(businessType: string): DefaultAccountTemplate[] {
    // Default chart of accounts for general business
    const generalTemplates: DefaultAccountTemplate[] = [
      // Assets
      { account_name: 'Current Assets', account_type: AccountType.ASSET, account_number: '1000', normal_balance: NormalBalance.DEBIT, account_level: 1 },
      { account_name: 'Cash', account_type: AccountType.ASSET, account_number: '1001', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '1000' },
      { account_name: 'Checking Account', account_type: AccountType.ASSET, account_number: '1002', normal_balance: NormalBalance.DEBIT, account_level: 3, parent_account_number: '1001' },
      { account_name: 'Savings Account', account_type: AccountType.ASSET, account_number: '1003', normal_balance: NormalBalance.DEBIT, account_level: 3, parent_account_number: '1001' },
      { account_name: 'Accounts Receivable', account_type: AccountType.ASSET, account_number: '1100', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '1000' },
      { account_name: 'Inventory', account_type: AccountType.ASSET, account_number: '1200', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '1000' },
      
      // Fixed Assets
      { account_name: 'Fixed Assets', account_type: AccountType.ASSET, account_number: '1500', normal_balance: NormalBalance.DEBIT, account_level: 1 },
      { account_name: 'Equipment', account_type: AccountType.ASSET, account_number: '1501', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '1500' },
      { account_name: 'Accumulated Depreciation', account_type: AccountType.ASSET, account_number: '1502', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '1500' },

      // Liabilities
      { account_name: 'Current Liabilities', account_type: AccountType.LIABILITY, account_number: '2000', normal_balance: NormalBalance.CREDIT, account_level: 1 },
      { account_name: 'Accounts Payable', account_type: AccountType.LIABILITY, account_number: '2001', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '2000' },
      { account_name: 'Credit Card Payable', account_type: AccountType.LIABILITY, account_number: '2002', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '2000' },
      { account_name: 'Sales Tax Payable', account_type: AccountType.LIABILITY, account_number: '2100', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '2000' },

      // Long-term Liabilities
      { account_name: 'Long-term Liabilities', account_type: AccountType.LIABILITY, account_number: '2500', normal_balance: NormalBalance.CREDIT, account_level: 1 },
      { account_name: 'Long-term Debt', account_type: AccountType.LIABILITY, account_number: '2501', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '2500' },

      // Equity
      { account_name: 'Equity', account_type: AccountType.EQUITY, account_number: '3000', normal_balance: NormalBalance.CREDIT, account_level: 1 },
      { account_name: 'Owner\'s Equity', account_type: AccountType.EQUITY, account_number: '3001', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '3000' },
      { account_name: 'Retained Earnings', account_type: AccountType.EQUITY, account_number: '3100', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '3000' },

      // Revenue
      { account_name: 'Revenue', account_type: AccountType.REVENUE, account_number: '4000', normal_balance: NormalBalance.CREDIT, account_level: 1 },
      { account_name: 'Sales Revenue', account_type: AccountType.REVENUE, account_number: '4001', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '4000' },
      { account_name: 'Service Revenue', account_type: AccountType.REVENUE, account_number: '4002', normal_balance: NormalBalance.CREDIT, account_level: 2, parent_account_number: '4000' },

      // Expenses
      { account_name: 'Operating Expenses', account_type: AccountType.EXPENSE, account_number: '5000', normal_balance: NormalBalance.DEBIT, account_level: 1 },
      { account_name: 'Cost of Goods Sold', account_type: AccountType.EXPENSE, account_number: '5001', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '5000' },
      { account_name: 'Office Supplies', account_type: AccountType.EXPENSE, account_number: '5100', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '5000' },
      { account_name: 'Rent Expense', account_type: AccountType.EXPENSE, account_number: '5200', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '5000' },
      { account_name: 'Utilities Expense', account_type: AccountType.EXPENSE, account_number: '5300', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '5000' },
      { account_name: 'Marketing Expense', account_type: AccountType.EXPENSE, account_number: '5400', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '5000' },
      { account_name: 'Professional Services', account_type: AccountType.EXPENSE, account_number: '5500', normal_balance: NormalBalance.DEBIT, account_level: 2, parent_account_number: '5000' }
    ];

    // Could extend with different templates for different business types
    switch (businessType.toLowerCase()) {
      case 'retail':
      case 'ecommerce':
        // Add retail-specific accounts
        return [...generalTemplates];
      case 'service':
        // Add service-specific accounts
        return [...generalTemplates];
      case 'manufacturing':
        // Add manufacturing-specific accounts
        return [...generalTemplates];
      default:
        return generalTemplates;
    }
  }
}
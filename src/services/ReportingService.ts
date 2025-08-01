import { EntityManager } from '@mikro-orm/core';
import { 
  GeneralLedgerEntry, 
  GeneralLedgerLine, 
  ChartOfAccount, 
  Organization,
  AccountType,
  NormalBalance,
  EntryStatus
} from '../models';

export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface AccountBalance {
  account: ChartOfAccount;
  balance: number;
  debit_total: number;
  credit_total: number;
}

export interface IncomeStatementData {
  organization: Organization;
  period: DateRange;
  revenue: {
    accounts: AccountBalance[];
    total: number;
  };
  expenses: {
    accounts: AccountBalance[];
    total: number;
  };
  net_income: number;
  generated_at: Date;
}

export interface BalanceSheetData {
  organization: Organization;
  as_of_date: string;
  assets: {
    current_assets: AccountBalance[];
    fixed_assets: AccountBalance[];
    total: number;
  };
  liabilities: {
    current_liabilities: AccountBalance[];
    long_term_liabilities: AccountBalance[];
    total: number;
  };
  equity: {
    accounts: AccountBalance[];
    total: number;
  };
  total_liabilities_and_equity: number;
  is_balanced: boolean;
  generated_at: Date;
}

export interface CashFlowData {
  organization: Organization;
  period: DateRange;
  operating_activities: {
    items: Array<{
      description: string;
      amount: number;
      account_ids: string[];
    }>;
    total: number;
  };
  investing_activities: {
    items: Array<{
      description: string;
      amount: number;
      account_ids: string[];
    }>;
    total: number;
  };
  financing_activities: {
    items: Array<{
      description: string;
      amount: number;
      account_ids: string[];
    }>;
    total: number;
  };
  net_cash_flow: number;
  beginning_cash: number;
  ending_cash: number;
  generated_at: Date;
}

export interface TrialBalanceData {
  organization: Organization;
  as_of_date: string;
  accounts: Array<{
    account: ChartOfAccount;
    debit_balance: number;
    credit_balance: number;
  }>;
  total_debits: number;
  total_credits: number;
  is_balanced: boolean;
  generated_at: Date;
}

export interface TransactionDrillDown {
  account: ChartOfAccount;
  transactions: Array<{
    entry: GeneralLedgerEntry;
    line: GeneralLedgerLine;
    amount: number;
    type: 'debit' | 'credit';
  }>;
  total_amount: number;
}

export class ReportingService {
  constructor(private em: EntityManager) {}

  /**
   * Generates Income Statement (Profit & Loss) for a date range
   */
  async generateIncomeStatement(
    organizationId: string, 
    dateRange: DateRange
  ): Promise<IncomeStatementData> {
    const organization = await this.em.findOneOrFail(Organization, { id: organizationId });

    // Get revenue and expense accounts
    const revenueAccounts = await this.getAccountBalances(
      organizationId, 
      [AccountType.REVENUE], 
      dateRange
    );

    const expenseAccounts = await this.getAccountBalances(
      organizationId, 
      [AccountType.EXPENSE], 
      dateRange
    );

    // Calculate totals
    const revenueTotal = revenueAccounts.reduce((sum, acc) => sum + acc.balance, 0);
    const expenseTotal = expenseAccounts.reduce((sum, acc) => sum + acc.balance, 0);
    const netIncome = revenueTotal - expenseTotal;

    return {
      organization,
      period: dateRange,
      revenue: {
        accounts: revenueAccounts,
        total: revenueTotal
      },
      expenses: {
        accounts: expenseAccounts,
        total: expenseTotal
      },
      net_income: netIncome,
      generated_at: new Date()
    };
  }

  /**
   * Generates Balance Sheet as of a specific date
   */
  async generateBalanceSheet(
    organizationId: string, 
    asOfDate: string
  ): Promise<BalanceSheetData> {
    const organization = await this.em.findOneOrFail(Organization, { id: organizationId });

    // Get account balances as of the specified date
    const assetAccounts = await this.getAccountBalances(
      organizationId, 
      [AccountType.ASSET], 
      { startDate: '1900-01-01', endDate: asOfDate }
    );

    const liabilityAccounts = await this.getAccountBalances(
      organizationId, 
      [AccountType.LIABILITY], 
      { startDate: '1900-01-01', endDate: asOfDate }
    );

    const equityAccounts = await this.getAccountBalances(
      organizationId, 
      [AccountType.EQUITY], 
      { startDate: '1900-01-01', endDate: asOfDate }
    );

    // Separate current and fixed assets (simplified logic)
    const currentAssets = assetAccounts.filter(acc => 
      this.isCurrentAsset(acc.account)
    );
    const fixedAssets = assetAccounts.filter(acc => 
      !this.isCurrentAsset(acc.account)
    );

    // Separate current and long-term liabilities (simplified logic)
    const currentLiabilities = liabilityAccounts.filter(acc => 
      this.isCurrentLiability(acc.account)
    );
    const longTermLiabilities = liabilityAccounts.filter(acc => 
      !this.isCurrentLiability(acc.account)
    );

    // Calculate totals
    const totalAssets = assetAccounts.reduce((sum, acc) => sum + acc.balance, 0);
    const totalLiabilities = liabilityAccounts.reduce((sum, acc) => sum + acc.balance, 0);
    const totalEquity = equityAccounts.reduce((sum, acc) => sum + acc.balance, 0);
    const totalLiabilitiesAndEquity = totalLiabilities + totalEquity;

    return {
      organization,
      as_of_date: asOfDate,
      assets: {
        current_assets: currentAssets,
        fixed_assets: fixedAssets,
        total: totalAssets
      },
      liabilities: {
        current_liabilities: currentLiabilities,
        long_term_liabilities: longTermLiabilities,
        total: totalLiabilities
      },
      equity: {
        accounts: equityAccounts,
        total: totalEquity
      },
      total_liabilities_and_equity: totalLiabilitiesAndEquity,
      is_balanced: Math.abs(totalAssets - totalLiabilitiesAndEquity) < 0.01,
      generated_at: new Date()
    };
  }

  /**
   * Generates Cash Flow Statement for a date range
   */
  async generateCashFlowStatement(
    organizationId: string, 
    dateRange: DateRange
  ): Promise<CashFlowData> {
    const organization = await this.em.findOneOrFail(Organization, { id: organizationId });

    // Get cash accounts
    const cashAccounts = await this.getCashAccounts(organizationId);
    
    // Calculate beginning cash balance
    const beginningCash = await this.getCashBalance(
      organizationId, 
      this.getPreviousDay(dateRange.startDate)
    );

    // Get all cash-affecting transactions for the period
    const cashTransactions = await this.getCashTransactions(organizationId, dateRange);

    // Categorize cash flows
    const operatingActivities = this.categorizeOperatingActivities(cashTransactions);
    const investingActivities = this.categorizeInvestingActivities(cashTransactions);
    const financingActivities = this.categorizeFinancingActivities(cashTransactions);

    // Calculate totals
    const operatingTotal = operatingActivities.reduce((sum, item) => sum + item.amount, 0);
    const investingTotal = investingActivities.reduce((sum, item) => sum + item.amount, 0);
    const financingTotal = financingActivities.reduce((sum, item) => sum + item.amount, 0);
    const netCashFlow = operatingTotal + investingTotal + financingTotal;
    const endingCash = beginningCash + netCashFlow;

    return {
      organization,
      period: dateRange,
      operating_activities: {
        items: operatingActivities,
        total: operatingTotal
      },
      investing_activities: {
        items: investingActivities,
        total: investingTotal
      },
      financing_activities: {
        items: financingActivities,
        total: financingTotal
      },
      net_cash_flow: netCashFlow,
      beginning_cash: beginningCash,
      ending_cash: endingCash,
      generated_at: new Date()
    };
  }

  /**
   * Generates Trial Balance as of a specific date
   */
  async getTrialBalance(
    organizationId: string, 
    asOfDate: string
  ): Promise<TrialBalanceData> {
    const organization = await this.em.findOneOrFail(Organization, { id: organizationId });

    // Get all posted entries up to the specified date
    const entries = await this.em.find(GeneralLedgerEntry, {
      organization: { id: organizationId },
      status: EntryStatus.POSTED,
      date: { $lte: asOfDate }
    });

    const entryIds = entries.map(e => e.id);

    // Get all lines for these entries
    const lines = await this.em.find(GeneralLedgerLine, {
      entry: { id: { $in: entryIds } }
    }, { populate: ['account'] });

    // Group by account and calculate balances
    const accountBalances = new Map<string, {
      account: ChartOfAccount;
      total_debits: number;
      total_credits: number;
    }>();

    for (const line of lines) {
      const accountId = line.account.id;
      
      if (!accountBalances.has(accountId)) {
        accountBalances.set(accountId, {
          account: line.account,
          total_debits: 0,
          total_credits: 0
        });
      }

      const balance = accountBalances.get(accountId)!;
      if (line.debit) {
        balance.total_debits += line.debit;
      }
      if (line.credit) {
        balance.total_credits += line.credit;
      }
    }

    // Convert to result format
    const accounts = Array.from(accountBalances.values()).map(balance => ({
      account: balance.account,
      debit_balance: balance.total_debits > balance.total_credits ? 
        balance.total_debits - balance.total_credits : 0,
      credit_balance: balance.total_credits > balance.total_debits ? 
        balance.total_credits - balance.total_debits : 0
    }));

    // Calculate totals
    const totalDebits = accounts.reduce((sum, acc) => sum + acc.debit_balance, 0);
    const totalCredits = accounts.reduce((sum, acc) => sum + acc.credit_balance, 0);

    return {
      organization,
      as_of_date: asOfDate,
      accounts: accounts.sort((a, b) => 
        a.account.account_number?.localeCompare(b.account.account_number || '') || 0
      ),
      total_debits: totalDebits,
      total_credits: totalCredits,
      is_balanced: Math.abs(totalDebits - totalCredits) < 0.01,
      generated_at: new Date()
    };
  }

  /**
   * Gets transaction drill-down for a specific account and period
   */
  async getTransactionDrillDown(
    accountId: string,
    dateRange: DateRange
  ): Promise<TransactionDrillDown> {
    const account = await this.em.findOneOrFail(ChartOfAccount, { id: accountId });

    // Get all lines for this account in the date range
    const lines = await this.em.find(GeneralLedgerLine, {
      account: { id: accountId },
      entry: {
        date: { $gte: dateRange.startDate, $lte: dateRange.endDate },
        status: EntryStatus.POSTED
      }
    }, { populate: ['entry'] });

    // Convert to drill-down format
    const transactions = lines.map(line => ({
      entry: line.entry,
      line,
      amount: line.debit || line.credit || 0,
      type: line.debit ? 'debit' as const : 'credit' as const
    }));

    const totalAmount = transactions.reduce((sum, txn) => sum + txn.amount, 0);

    return {
      account,
      transactions,
      total_amount: totalAmount
    };
  }

  /**
   * Compares financial statements between two periods
   */
  async compareIncomeStatements(
    organizationId: string,
    currentPeriod: DateRange,
    previousPeriod: DateRange
  ): Promise<{
    current: IncomeStatementData;
    previous: IncomeStatementData;
    variance: {
      revenue_change: number;
      expense_change: number;
      net_income_change: number;
      revenue_change_percent: number;
      expense_change_percent: number;
      net_income_change_percent: number;
    };
  }> {
    const [current, previous] = await Promise.all([
      this.generateIncomeStatement(organizationId, currentPeriod),
      this.generateIncomeStatement(organizationId, previousPeriod)
    ]);

    const revenueChange = current.revenue.total - previous.revenue.total;
    const expenseChange = current.expenses.total - previous.expenses.total;
    const netIncomeChange = current.net_income - previous.net_income;

    return {
      current,
      previous,
      variance: {
        revenue_change: revenueChange,
        expense_change: expenseChange,
        net_income_change: netIncomeChange,
        revenue_change_percent: previous.revenue.total !== 0 ? 
          (revenueChange / previous.revenue.total) * 100 : 0,
        expense_change_percent: previous.expenses.total !== 0 ? 
          (expenseChange / previous.expenses.total) * 100 : 0,
        net_income_change_percent: previous.net_income !== 0 ? 
          (netIncomeChange / previous.net_income) * 100 : 0
      }
    };
  }

  // Private helper methods

  private async getAccountBalances(
    organizationId: string,
    accountTypes: AccountType[],
    dateRange: DateRange
  ): Promise<AccountBalance[]> {
    // Get accounts of specified types
    const accounts = await this.em.find(ChartOfAccount, {
      organization: { id: organizationId },
      account_type: { $in: accountTypes },
      is_active: true
    });

    const balances: AccountBalance[] = [];

    for (const account of accounts) {
      // Get all posted entries for this account in the date range
      const lines = await this.em.find(GeneralLedgerLine, {
        account: { id: account.id },
        entry: {
          organization: { id: organizationId },
          status: EntryStatus.POSTED,
          date: { $gte: dateRange.startDate, $lte: dateRange.endDate }
        }
      });

      let debitTotal = 0;
      let creditTotal = 0;

      lines.forEach(line => {
        if (line.debit) debitTotal += line.debit;
        if (line.credit) creditTotal += line.credit;
      });

      // Calculate balance based on account's normal balance
      let balance = 0;
      if (account.normal_balance === NormalBalance.DEBIT) {
        balance = debitTotal - creditTotal;
      } else {
        balance = creditTotal - debitTotal;
      }

      // For income statement, we want positive values
      if (accountTypes.includes(AccountType.REVENUE) || accountTypes.includes(AccountType.EXPENSE)) {
        balance = Math.abs(balance);
      }

      balances.push({
        account,
        balance,
        debit_total: debitTotal,
        credit_total: creditTotal
      });
    }

    return balances.filter(b => b.balance !== 0); // Only return accounts with balances
  }

  private async getCashAccounts(organizationId: string): Promise<ChartOfAccount[]> {
    return this.em.find(ChartOfAccount, {
      organization: { id: organizationId },
      account_type: AccountType.ASSET,
      is_active: true,
      $or: [
        { account_name: { $ilike: '%cash%' } },
        { account_name: { $ilike: '%checking%' } },
        { account_name: { $ilike: '%savings%' } }
      ]
    });
  }

  private async getCashBalance(organizationId: string, asOfDate: string): Promise<number> {
    const cashAccounts = await this.getCashAccounts(organizationId);
    let totalCash = 0;

    for (const account of cashAccounts) {
      const lines = await this.em.find(GeneralLedgerLine, {
        account: { id: account.id },
        entry: {
          organization: { id: organizationId },
          status: EntryStatus.POSTED,
          date: { $lte: asOfDate }
        }
      });

      let accountBalance = 0;
      lines.forEach(line => {
        if (line.debit) accountBalance += line.debit;
        if (line.credit) accountBalance -= line.credit;
      });

      totalCash += accountBalance;
    }

    return totalCash;
  }

  private async getCashTransactions(
    organizationId: string, 
    dateRange: DateRange
  ): Promise<GeneralLedgerLine[]> {
    const cashAccounts = await this.getCashAccounts(organizationId);
    const cashAccountIds = cashAccounts.map(acc => acc.id);

    return this.em.find(GeneralLedgerLine, {
      account: { id: { $in: cashAccountIds } },
      entry: {
        organization: { id: organizationId },
        status: EntryStatus.POSTED,
        date: { $gte: dateRange.startDate, $lte: dateRange.endDate }
      }
    }, { populate: ['entry', 'account'] });
  }

  private categorizeOperatingActivities(transactions: GeneralLedgerLine[]): Array<{
    description: string;
    amount: number;
    account_ids: string[];
  }> {
    // Simplified categorization - in a real system, this would be more sophisticated
    const operatingItems: Array<{
      description: string;
      amount: number;
      account_ids: string[];
    }> = [];

    // Group transactions by description/type
    const grouped = new Map<string, { amount: number; account_ids: string[] }>();

    transactions.forEach(line => {
      const description = line.entry.description;
      const amount = (line.debit || 0) - (line.credit || 0);
      
      if (!grouped.has(description)) {
        grouped.set(description, { amount: 0, account_ids: [] });
      }
      
      const group = grouped.get(description)!;
      group.amount += amount;
      if (!group.account_ids.includes(line.account.id)) {
        group.account_ids.push(line.account.id);
      }
    });

    // Convert to array format
    for (const [description, data] of grouped) {
      if (Math.abs(data.amount) > 0.01) { // Only include non-zero amounts
        operatingItems.push({
          description,
          amount: data.amount,
          account_ids: data.account_ids
        });
      }
    }

    return operatingItems;
  }

  private categorizeInvestingActivities(transactions: GeneralLedgerLine[]): Array<{
    description: string;
    amount: number;
    account_ids: string[];
  }> {
    // Simplified - would need more sophisticated logic to identify investing activities
    return [];
  }

  private categorizeFinancingActivities(transactions: GeneralLedgerLine[]): Array<{
    description: string;
    amount: number;
    account_ids: string[];
  }> {
    // Simplified - would need more sophisticated logic to identify financing activities
    return [];
  }

  private isCurrentAsset(account: ChartOfAccount): boolean {
    const name = account.account_name.toLowerCase();
    return name.includes('cash') || 
           name.includes('checking') || 
           name.includes('savings') || 
           name.includes('receivable') || 
           name.includes('inventory') ||
           name.includes('prepaid');
  }

  private isCurrentLiability(account: ChartOfAccount): boolean {
    const name = account.account_name.toLowerCase();
    return name.includes('payable') || 
           name.includes('accrued') || 
           name.includes('tax') ||
           name.includes('short-term') ||
           !name.includes('long-term');
  }

  private getPreviousDay(date: string): string {
    const d = new Date(date);
    d.setDate(d.getDate() - 1);
    return d.toISOString().split('T')[0];
  }
}
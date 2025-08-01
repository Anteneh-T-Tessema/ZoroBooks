import { ReportingService, DateRange, IncomeStatementData, BalanceSheetData } from '../ReportingService';
import { AccountType, NormalBalance, EntryStatus } from '../../models';

describe('ReportingService Unit Tests', () => {
  let reportingService: ReportingService;
  let mockEntityManager: any;

  beforeEach(() => {
    mockEntityManager = {
      findOneOrFail: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
    };
    
    reportingService = new ReportingService(mockEntityManager);
  });

  describe('generateIncomeStatement', () => {
    const mockOrganization = { id: 'org-1', name: 'Test Organization' };
    const dateRange: DateRange = { startDate: '2024-01-01', endDate: '2024-12-31' };

    const mockRevenueAccounts = [
      {
        id: 'rev-1',
        account_name: 'Service Revenue',
        account_type: AccountType.REVENUE,
        normal_balance: NormalBalance.CREDIT
      }
    ];

    const mockExpenseAccounts = [
      {
        id: 'exp-1',
        account_name: 'Office Expenses',
        account_type: AccountType.EXPENSE,
        normal_balance: NormalBalance.DEBIT
      }
    ];

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockOrganization);
      
      // Mock getAccountBalances calls
      jest.spyOn(reportingService as any, 'getAccountBalances')
        .mockResolvedValueOnce([
          { account: mockRevenueAccounts[0], balance: 50000, debit_total: 0, credit_total: 50000 }
        ])
        .mockResolvedValueOnce([
          { account: mockExpenseAccounts[0], balance: 30000, debit_total: 30000, credit_total: 0 }
        ]);
    });

    it('should generate income statement correctly', async () => {
      const result = await reportingService.generateIncomeStatement('org-1', dateRange);

      expect(result.organization).toBe(mockOrganization);
      expect(result.period).toBe(dateRange);
      expect(result.revenue.total).toBe(50000);
      expect(result.expenses.total).toBe(30000);
      expect(result.net_income).toBe(20000);
      expect(result.generated_at).toBeInstanceOf(Date);
    });

    it('should handle negative net income', async () => {
      // Reset mocks and set up new ones
      jest.restoreAllMocks();
      mockEntityManager.findOneOrFail.mockResolvedValue(mockOrganization);
      
      // Mock higher expenses than revenue
      jest.spyOn(reportingService as any, 'getAccountBalances')
        .mockResolvedValueOnce([
          { account: mockRevenueAccounts[0], balance: 20000, debit_total: 0, credit_total: 20000 }
        ])
        .mockResolvedValueOnce([
          { account: mockExpenseAccounts[0], balance: 35000, debit_total: 35000, credit_total: 0 }
        ]);

      const result = await reportingService.generateIncomeStatement('org-1', dateRange);

      expect(result.net_income).toBe(-15000);
    });
  });

  describe('generateBalanceSheet', () => {
    const mockOrganization = { id: 'org-1', name: 'Test Organization' };
    const asOfDate = '2024-12-31';

    const mockAssetAccounts = [
      {
        account: { id: 'cash', account_name: 'Cash', account_type: AccountType.ASSET },
        balance: 10000,
        debit_total: 10000,
        credit_total: 0
      },
      {
        account: { id: 'equipment', account_name: 'Equipment', account_type: AccountType.ASSET },
        balance: 25000,
        debit_total: 25000,
        credit_total: 0
      }
    ];

    const mockLiabilityAccounts = [
      {
        account: { id: 'payable', account_name: 'Accounts Payable', account_type: AccountType.LIABILITY },
        balance: 5000,
        debit_total: 0,
        credit_total: 5000
      }
    ];

    const mockEquityAccounts = [
      {
        account: { id: 'equity', account_name: 'Owner Equity', account_type: AccountType.EQUITY },
        balance: 30000,
        debit_total: 0,
        credit_total: 30000
      }
    ];

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockOrganization);
      
      // Mock getAccountBalances calls for assets, liabilities, and equity
      jest.spyOn(reportingService as any, 'getAccountBalances')
        .mockResolvedValueOnce(mockAssetAccounts)
        .mockResolvedValueOnce(mockLiabilityAccounts)
        .mockResolvedValueOnce(mockEquityAccounts);
    });

    it('should generate balanced balance sheet', async () => {
      const result = await reportingService.generateBalanceSheet('org-1', asOfDate);

      expect(result.organization).toBe(mockOrganization);
      expect(result.as_of_date).toBe(asOfDate);
      expect(result.assets.total).toBe(35000);
      expect(result.liabilities.total).toBe(5000);
      expect(result.equity.total).toBe(30000);
      expect(result.total_liabilities_and_equity).toBe(35000);
      expect(result.is_balanced).toBe(true);
    });

    it('should detect unbalanced balance sheet', async () => {
      // Reset mocks and set up new ones
      jest.restoreAllMocks();
      mockEntityManager.findOneOrFail.mockResolvedValue(mockOrganization);
      
      // Mock unbalanced accounts
      const unbalancedEquity = [
        {
          account: { id: 'equity', account_name: 'Owner Equity', account_type: AccountType.EQUITY },
          balance: 25000, // This will make it unbalanced
          debit_total: 0,
          credit_total: 25000
        }
      ];

      jest.spyOn(reportingService as any, 'getAccountBalances')
        .mockResolvedValueOnce(mockAssetAccounts)
        .mockResolvedValueOnce(mockLiabilityAccounts)
        .mockResolvedValueOnce(unbalancedEquity);

      const result = await reportingService.generateBalanceSheet('org-1', asOfDate);

      expect(result.assets.total).toBe(35000);
      expect(result.total_liabilities_and_equity).toBe(30000);
      expect(result.is_balanced).toBe(false);
    });

    it('should categorize current and fixed assets correctly', async () => {
      // Mock isCurrentAsset method
      jest.spyOn(reportingService as any, 'isCurrentAsset')
        .mockReturnValueOnce(true)  // Cash is current
        .mockReturnValueOnce(false); // Equipment is fixed

      const result = await reportingService.generateBalanceSheet('org-1', asOfDate);

      expect(result.assets.current_assets).toHaveLength(1);
      expect(result.assets.current_assets[0].account.account_name).toBe('Cash');
      expect(result.assets.fixed_assets).toHaveLength(1);
      expect(result.assets.fixed_assets[0].account.account_name).toBe('Equipment');
    });
  });

  describe('generateCashFlowStatement', () => {
    const mockOrganization = { id: 'org-1', name: 'Test Organization' };
    const dateRange: DateRange = { startDate: '2024-01-01', endDate: '2024-12-31' };

    const mockCashAccounts = [
      { id: 'cash', account_name: 'Cash', account_type: AccountType.ASSET }
    ];

    const mockCashTransactions = [
      {
        id: 'line-1',
        account: mockCashAccounts[0],
        entry: { id: 'entry-1', description: 'Service Revenue' },
        debit: 1000,
        credit: null
      },
      {
        id: 'line-2',
        account: mockCashAccounts[0],
        entry: { id: 'entry-2', description: 'Office Rent' },
        debit: null,
        credit: 500
      }
    ];

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockOrganization);
      
      jest.spyOn(reportingService as any, 'getCashAccounts').mockResolvedValue(mockCashAccounts);
      jest.spyOn(reportingService as any, 'getCashBalance')
        .mockResolvedValueOnce(5000); // Beginning cash
      jest.spyOn(reportingService as any, 'getCashTransactions').mockResolvedValue(mockCashTransactions);
      jest.spyOn(reportingService as any, 'categorizeOperatingActivities').mockReturnValue([
        { description: 'Service Revenue', amount: 1000, account_ids: ['cash'] },
        { description: 'Office Rent', amount: -500, account_ids: ['cash'] }
      ]);
      jest.spyOn(reportingService as any, 'categorizeInvestingActivities').mockReturnValue([]);
      jest.spyOn(reportingService as any, 'categorizeFinancingActivities').mockReturnValue([]);
    });

    it('should generate cash flow statement correctly', async () => {
      const result = await reportingService.generateCashFlowStatement('org-1', dateRange);

      expect(result.organization).toBe(mockOrganization);
      expect(result.period).toBe(dateRange);
      expect(result.beginning_cash).toBe(5000);
      expect(result.operating_activities.total).toBe(500); // 1000 - 500
      expect(result.net_cash_flow).toBe(500);
      expect(result.ending_cash).toBe(5500); // 5000 + 500
    });

    it('should handle negative cash flow', async () => {
      jest.spyOn(reportingService as any, 'categorizeOperatingActivities').mockReturnValue([
        { description: 'Large Expense', amount: -2000, account_ids: ['cash'] }
      ]);

      const result = await reportingService.generateCashFlowStatement('org-1', dateRange);

      expect(result.operating_activities.total).toBe(-2000);
      expect(result.net_cash_flow).toBe(-2000);
      expect(result.ending_cash).toBe(3000); // 5000 - 2000
    });
  });

  describe('getTrialBalance', () => {
    const mockOrganization = { id: 'org-1', name: 'Test Organization' };
    const asOfDate = '2024-12-31';

    const mockEntries = [
      { id: 'entry-1', organization: { id: 'org-1' }, status: EntryStatus.POSTED, date: '2024-06-15' }
    ];

    const mockLines = [
      {
        account: { id: 'cash', account_name: 'Cash', account_number: '1001' },
        debit: 1000,
        credit: null
      },
      {
        account: { id: 'revenue', account_name: 'Revenue', account_number: '4001' },
        debit: null,
        credit: 1000
      }
    ];

    beforeEach(() => {
      jest.clearAllMocks();
      mockEntityManager.findOneOrFail.mockResolvedValue(mockOrganization);
      mockEntityManager.find
        .mockResolvedValueOnce(mockEntries) // General ledger entries
        .mockResolvedValueOnce(mockLines);  // General ledger lines
    });

    it('should generate balanced trial balance', async () => {
      const result = await reportingService.getTrialBalance('org-1', asOfDate);

      expect(result.organization).toBe(mockOrganization);
      expect(result.as_of_date).toBe(asOfDate);
      expect(result.accounts).toHaveLength(2);
      expect(result.total_debits).toBe(1000);
      expect(result.total_credits).toBe(1000);
      expect(result.is_balanced).toBe(true);
    });

    it('should sort accounts by account number', async () => {
      const result = await reportingService.getTrialBalance('org-1', asOfDate);

      expect(result.accounts[0].account.account_number).toBe('1001');
      expect(result.accounts[1].account.account_number).toBe('4001');
    });

    it('should detect unbalanced trial balance', async () => {
      const unbalancedLines = [
        {
          account: { id: 'cash', account_name: 'Cash', account_number: '1001' },
          debit: 1000,
          credit: null
        },
        {
          account: { id: 'revenue', account_name: 'Revenue', account_number: '4001' },
          debit: null,
          credit: 800 // Unbalanced
        }
      ];

      // Override the beforeEach mock setup
      mockEntityManager.find
        .mockReset()
        .mockResolvedValueOnce(mockEntries)
        .mockResolvedValueOnce(unbalancedLines);

      const result = await reportingService.getTrialBalance('org-1', asOfDate);

      expect(result.total_debits).toBe(1000);
      expect(result.total_credits).toBe(800);
      expect(result.is_balanced).toBe(false);
    });
  });

  describe('getTransactionDrillDown', () => {
    const mockAccount = { id: 'cash', account_name: 'Cash' };
    const dateRange: DateRange = { startDate: '2024-01-01', endDate: '2024-12-31' };

    const mockLines = [
      {
        id: 'line-1',
        account: mockAccount,
        entry: { id: 'entry-1', description: 'Service Payment' },
        debit: 500,
        credit: null
      },
      {
        id: 'line-2',
        account: mockAccount,
        entry: { id: 'entry-2', description: 'Office Rent' },
        debit: null,
        credit: 300
      }
    ];

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockAccount);
      mockEntityManager.find.mockResolvedValue(mockLines);
    });

    it('should return transaction drill-down correctly', async () => {
      const result = await reportingService.getTransactionDrillDown('cash', dateRange);

      expect(result.account).toBe(mockAccount);
      expect(result.transactions).toHaveLength(2);
      expect(result.transactions[0].type).toBe('debit');
      expect(result.transactions[0].amount).toBe(500);
      expect(result.transactions[1].type).toBe('credit');
      expect(result.transactions[1].amount).toBe(300);
      expect(result.total_amount).toBe(800);
    });
  });

  describe('compareIncomeStatements', () => {
    const currentPeriod: DateRange = { startDate: '2024-01-01', endDate: '2024-12-31' };
    const previousPeriod: DateRange = { startDate: '2023-01-01', endDate: '2023-12-31' };

    const mockCurrentStatement: IncomeStatementData = {
      organization: { id: 'org-1', name: 'Test Org' } as any,
      period: currentPeriod,
      revenue: { accounts: [], total: 60000 },
      expenses: { accounts: [], total: 35000 },
      net_income: 25000,
      generated_at: new Date()
    };

    const mockPreviousStatement: IncomeStatementData = {
      organization: { id: 'org-1', name: 'Test Org' } as any,
      period: previousPeriod,
      revenue: { accounts: [], total: 50000 },
      expenses: { accounts: [], total: 30000 },
      net_income: 20000,
      generated_at: new Date()
    };

    beforeEach(() => {
      jest.spyOn(reportingService, 'generateIncomeStatement')
        .mockResolvedValueOnce(mockCurrentStatement)
        .mockResolvedValueOnce(mockPreviousStatement);
    });

    it('should compare income statements correctly', async () => {
      const result = await reportingService.compareIncomeStatements('org-1', currentPeriod, previousPeriod);

      expect(result.current).toBe(mockCurrentStatement);
      expect(result.previous).toBe(mockPreviousStatement);
      expect(result.variance.revenue_change).toBe(10000);
      expect(result.variance.expense_change).toBe(5000);
      expect(result.variance.net_income_change).toBe(5000);
      expect(result.variance.revenue_change_percent).toBe(20); // (10000/50000) * 100
      expect(result.variance.expense_change_percent).toBeCloseTo(16.67, 2); // (5000/30000) * 100
      expect(result.variance.net_income_change_percent).toBe(25); // (5000/20000) * 100
    });

    it('should handle zero previous values', async () => {
      // Reset mocks
      jest.restoreAllMocks();
      
      const zeroPreviousStatement = {
        ...mockPreviousStatement,
        revenue: { accounts: [], total: 0 },
        expenses: { accounts: [], total: 0 },
        net_income: 0
      };

      jest.spyOn(reportingService, 'generateIncomeStatement')
        .mockResolvedValueOnce(mockCurrentStatement)
        .mockResolvedValueOnce(zeroPreviousStatement);

      const result = await reportingService.compareIncomeStatements('org-1', currentPeriod, previousPeriod);

      expect(result.variance.revenue_change_percent).toBe(0);
      expect(result.variance.expense_change_percent).toBe(0);
      expect(result.variance.net_income_change_percent).toBe(0);
    });
  });

  describe('helper methods', () => {
    describe('isCurrentAsset', () => {
      it('should identify current assets correctly', () => {
        const isCurrentAsset = (reportingService as any).isCurrentAsset.bind(reportingService);
        
        expect(isCurrentAsset({ account_name: 'Cash' })).toBe(true);
        expect(isCurrentAsset({ account_name: 'Checking Account' })).toBe(true);
        expect(isCurrentAsset({ account_name: 'Accounts Receivable' })).toBe(true);
        expect(isCurrentAsset({ account_name: 'Inventory' })).toBe(true);
        expect(isCurrentAsset({ account_name: 'Equipment' })).toBe(false);
        expect(isCurrentAsset({ account_name: 'Building' })).toBe(false);
      });
    });

    describe('isCurrentLiability', () => {
      it('should identify current liabilities correctly', () => {
        const isCurrentLiability = (reportingService as any).isCurrentLiability.bind(reportingService);
        
        expect(isCurrentLiability({ account_name: 'Accounts Payable' })).toBe(true);
        expect(isCurrentLiability({ account_name: 'Accrued Expenses' })).toBe(true);
        expect(isCurrentLiability({ account_name: 'Tax Payable' })).toBe(true);
        expect(isCurrentLiability({ account_name: 'Long-term Debt' })).toBe(false);
      });
    });

    describe('getPreviousDay', () => {
      it('should return previous day correctly', () => {
        const getPreviousDay = (reportingService as any).getPreviousDay.bind(reportingService);
        
        expect(getPreviousDay('2024-01-02')).toBe('2024-01-01');
        expect(getPreviousDay('2024-03-01')).toBe('2024-02-29'); // Leap year
        expect(getPreviousDay('2024-01-01')).toBe('2023-12-31'); // Year boundary
      });
    });

    describe('categorizeOperatingActivities', () => {
      it('should categorize operating activities correctly', () => {
        const categorizeOperatingActivities = (reportingService as any).categorizeOperatingActivities.bind(reportingService);
        
        const mockTransactions = [
          {
            entry: { description: 'Service Revenue' },
            account: { id: 'cash' },
            debit: 1000,
            credit: null
          },
          {
            entry: { description: 'Office Rent' },
            account: { id: 'cash' },
            debit: null,
            credit: 500
          }
        ];

        const result = categorizeOperatingActivities(mockTransactions);
        
        expect(result).toHaveLength(2);
        expect(result[0].description).toBe('Service Revenue');
        expect(result[0].amount).toBe(1000);
        expect(result[1].description).toBe('Office Rent');
        expect(result[1].amount).toBe(-500);
      });

      it('should group transactions by description', () => {
        const categorizeOperatingActivities = (reportingService as any).categorizeOperatingActivities.bind(reportingService);
        
        const mockTransactions = [
          {
            entry: { description: 'Service Revenue' },
            account: { id: 'cash' },
            debit: 500,
            credit: null
          },
          {
            entry: { description: 'Service Revenue' },
            account: { id: 'cash' },
            debit: 300,
            credit: null
          }
        ];

        const result = categorizeOperatingActivities(mockTransactions);
        
        expect(result).toHaveLength(1);
        expect(result[0].description).toBe('Service Revenue');
        expect(result[0].amount).toBe(800);
      });
    });
  });
});
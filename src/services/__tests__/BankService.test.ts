import { BankService, PlaidConfig, BankConnectionData, SyncOptions } from '../BankService';
import { TransactionStatus } from '../../models';

// Mock Plaid SDK
jest.mock('plaid', () => ({
  PlaidApi: jest.fn().mockImplementation(() => ({
    itemPublicTokenExchange: jest.fn(),
    accountsGet: jest.fn(),
    transactionsGet: jest.fn(),
  })),
  Configuration: jest.fn(),
  PlaidEnvironments: {
    sandbox: 'https://sandbox.plaid.com',
    development: 'https://development.plaid.com',
    production: 'https://production.plaid.com',
  },
}));

describe('BankService Unit Tests', () => {
  let bankService: BankService;
  let mockEntityManager: any;
  let mockPlaidClient: any;
  let mockConfig: PlaidConfig;

  beforeEach(() => {
    mockEntityManager = {
      findOneOrFail: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      findAndCount: jest.fn(),
      create: jest.fn(),
      persistAndFlush: jest.fn(),
      removeAndFlush: jest.fn(),
      count: jest.fn(),
    };

    mockPlaidClient = {
      itemPublicTokenExchange: jest.fn(),
      accountsGet: jest.fn(),
      transactionsGet: jest.fn(),
    };

    mockConfig = {
      clientId: 'test-client-id',
      secret: 'test-secret',
      environment: 'sandbox'
    };

    bankService = new BankService(mockEntityManager, mockConfig);
    // Replace the plaidClient with our mock
    (bankService as any).plaidClient = mockPlaidClient;
  });

  describe('connectBankAccount', () => {
    const mockOrganization = { id: 'org-1', name: 'Test Org' };
    const mockPlaidAccount = {
      account_id: 'account-1',
      name: 'Test Checking',
      official_name: 'Test Bank Checking Account',
      type: 'depository'
    };

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockOrganization);
      
      mockPlaidClient.itemPublicTokenExchange.mockResolvedValue({
        data: {
          access_token: 'access-token-123',
          item_id: 'item-123'
        }
      });

      mockPlaidClient.accountsGet.mockResolvedValue({
        data: {
          accounts: [mockPlaidAccount]
        }
      });

      mockEntityManager.create.mockReturnValue({ id: 'connection-1' });
      mockEntityManager.persistAndFlush.mockResolvedValue(undefined);

      // Mock the syncTransactions method
      jest.spyOn(bankService, 'syncTransactions').mockResolvedValue({
        imported: 0,
        duplicates: 0,
        errors: [],
        transactions: []
      });
    });

    it('should connect bank account successfully', async () => {
      const connectionData: BankConnectionData = {
        public_token: 'public-token-123',
        account_name: 'My Checking Account'
      };

      const result = await bankService.connectBankAccount('org-1', connectionData);

      expect(mockPlaidClient.itemPublicTokenExchange).toHaveBeenCalledWith({
        public_token: 'public-token-123'
      });

      expect(mockPlaidClient.accountsGet).toHaveBeenCalledWith({
        access_token: 'access-token-123'
      });

      expect(mockEntityManager.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          organization: mockOrganization,
          plaid_item_id: 'item-123',
          bank_name: 'Test Checking',
          account_name: 'My Checking Account',
          account_type: 'depository',
          is_active: true
        })
      );

      expect(bankService.syncTransactions).toHaveBeenCalled();
    });

    it('should use specific account when account_id is provided', async () => {
      const multipleAccounts = [
        { account_id: 'account-1', name: 'Checking', type: 'depository' },
        { account_id: 'account-2', name: 'Savings', type: 'depository' }
      ];

      mockPlaidClient.accountsGet.mockResolvedValue({
        data: { accounts: multipleAccounts }
      });

      const connectionData: BankConnectionData = {
        public_token: 'public-token-123',
        account_id: 'account-2'
      };

      await bankService.connectBankAccount('org-1', connectionData);

      expect(mockEntityManager.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          bank_name: 'Savings'
        })
      );
    });

    it('should throw error when specified account is not found', async () => {
      const connectionData: BankConnectionData = {
        public_token: 'public-token-123',
        account_id: 'non-existent-account'
      };

      await expect(bankService.connectBankAccount('org-1', connectionData))
        .rejects.toThrow('Failed to connect bank account: Specified account not found');
    });

    it('should handle Plaid API errors', async () => {
      mockPlaidClient.itemPublicTokenExchange.mockRejectedValue(new Error('Invalid public token'));

      const connectionData: BankConnectionData = {
        public_token: 'invalid-token'
      };

      await expect(bankService.connectBankAccount('org-1', connectionData))
        .rejects.toThrow('Failed to connect bank account: Invalid public token');
    });
  });

  describe('syncTransactions', () => {
    const mockConnection = {
      id: 'connection-1',
      organization: { id: 'org-1' },
      plaid_access_token: 'encrypted-token',
      is_active: true,
      last_sync: new Date(),
      updated_at: new Date()
    };

    const mockPlaidTransactions = [
      {
        transaction_id: 'txn-1',
        date: '2024-01-15',
        amount: 25.50,
        name: 'Coffee Shop',
        merchant_name: 'Local Coffee',
        original_description: 'COFFEE SHOP PURCHASE'
      },
      {
        transaction_id: 'txn-2',
        date: '2024-01-14',
        amount: -1000.00,
        name: 'Salary Deposit',
        original_description: 'PAYROLL DEPOSIT'
      }
    ];

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockConnection);
      mockEntityManager.findOne.mockResolvedValue(null); // No duplicates
      mockEntityManager.create.mockImplementation((entity: any, data: any) => ({ ...data, id: 'new-txn-id' }));
      mockEntityManager.persistAndFlush.mockResolvedValue(undefined);

      mockPlaidClient.transactionsGet.mockResolvedValue({
        data: {
          transactions: mockPlaidTransactions
        }
      });

      // Mock token decryption
      jest.spyOn(bankService as any, 'decryptToken').mockResolvedValue('decrypted-access-token');
    });

    it('should sync transactions successfully', async () => {
      const result = await bankService.syncTransactions('connection-1');

      expect(result.imported).toBe(2);
      expect(result.duplicates).toBe(0);
      expect(result.errors).toHaveLength(0);
      expect(result.transactions).toHaveLength(2);

      expect(mockPlaidClient.transactionsGet).toHaveBeenCalledWith({
        access_token: 'decrypted-access-token',
        start_date: expect.any(String),
        end_date: expect.any(String),
        options: {
          count: 500,
          offset: 0
        }
      });

      expect(mockEntityManager.create).toHaveBeenCalledTimes(2);
      expect(mockEntityManager.persistAndFlush).toHaveBeenCalled();
    });

    it('should handle duplicate transactions', async () => {
      // Mock existing transaction
      mockEntityManager.findOne
        .mockResolvedValueOnce({ id: 'existing-txn-1' }) // First transaction is duplicate
        .mockResolvedValueOnce(null); // Second transaction is new

      const result = await bankService.syncTransactions('connection-1');

      expect(result.imported).toBe(1);
      expect(result.duplicates).toBe(1);
      expect(result.transactions).toHaveLength(1);
    });

    it('should use custom sync options', async () => {
      const options: SyncOptions = {
        startDate: '2024-01-01',
        endDate: '2024-01-31',
        count: 100,
        offset: 50
      };

      await bankService.syncTransactions('connection-1', options);

      expect(mockPlaidClient.transactionsGet).toHaveBeenCalledWith({
        access_token: 'decrypted-access-token',
        start_date: '2024-01-01',
        end_date: '2024-01-31',
        options: {
          count: 100,
          offset: 50
        }
      });
    });

    it('should throw error for inactive connection', async () => {
      const inactiveConnection = { ...mockConnection, is_active: false };
      mockEntityManager.findOneOrFail.mockResolvedValue(inactiveConnection);

      await expect(bankService.syncTransactions('connection-1'))
        .rejects.toThrow('Bank connection is not active');
    });

    it('should handle Plaid API errors during sync', async () => {
      mockPlaidClient.transactionsGet.mockRejectedValue(new Error('API rate limit exceeded'));

      await expect(bankService.syncTransactions('connection-1'))
        .rejects.toThrow('Failed to sync transactions: API rate limit exceeded');
    });

    it('should handle individual transaction processing errors', async () => {
      // Mock create to throw error for first transaction
      mockEntityManager.create
        .mockImplementationOnce(() => { throw new Error('Database error'); })
        .mockImplementationOnce((entity: any, data: any) => ({ ...data, id: 'new-txn-id' }));

      const result = await bankService.syncTransactions('connection-1');

      expect(result.imported).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('Failed to process transaction txn-1');
    });
  });

  describe('detectDuplicates', () => {
    const mockTransactions = [
      {
        id: 'txn-1',
        amount: 25.50,
        date: '2024-01-15',
        description: 'Coffee Shop'
      },
      {
        id: 'txn-2',
        amount: 25.50,
        date: '2024-01-15',
        description: 'Coffee Shop'
      },
      {
        id: 'txn-3',
        amount: 100.00,
        date: '2024-01-14',
        description: 'Grocery Store'
      },
      {
        id: 'txn-4',
        amount: 25.50,
        date: '2024-01-16',
        description: 'Local Coffee'
      }
    ];

    beforeEach(() => {
      mockEntityManager.find.mockResolvedValue(mockTransactions);
    });

    it('should detect exact duplicate transactions', async () => {
      const result = await bankService.detectDuplicates('org-1');

      expect(result.duplicates).toHaveLength(1);
      expect(result.total).toBe(1);
      expect(result.duplicates[0].original.id).toBe('txn-1');
      expect(result.duplicates[0].duplicates[0].id).toBe('txn-2');
    });

    it('should detect similar transactions within date range', async () => {
      // Mock areTransactionsSimilar to return true for txn-1 and txn-4
      jest.spyOn(bankService as any, 'areTransactionsSimilar')
        .mockImplementation((t1: any, t2: any) => {
          return (t1.id === 'txn-1' && t2.id === 'txn-4') ||
                 (t1.id === 'txn-1' && t2.id === 'txn-2');
        });

      const result = await bankService.detectDuplicates('org-1');

      expect(result.duplicates).toHaveLength(1);
      expect(result.duplicates[0].duplicates).toHaveLength(2);
    });
  });

  describe('getBankConnections', () => {
    it('should return bank connections for organization', async () => {
      const mockConnections = [
        { id: 'conn-1', bank_name: 'Bank A' },
        { id: 'conn-2', bank_name: 'Bank B' }
      ];

      mockEntityManager.find.mockResolvedValue(mockConnections);

      const result = await bankService.getBankConnections('org-1');

      expect(result).toEqual(mockConnections);
      expect(mockEntityManager.find).toHaveBeenCalledWith(
        expect.anything(),
        { organization: { id: 'org-1' } },
        { orderBy: { created_at: 'DESC' } }
      );
    });
  });

  describe('getBankTransactions', () => {
    it('should return bank transactions with default options', async () => {
      const mockTransactions = [
        { id: 'txn-1', description: 'Transaction 1' },
        { id: 'txn-2', description: 'Transaction 2' }
      ];

      mockEntityManager.findAndCount.mockResolvedValue([mockTransactions, 2]);

      const result = await bankService.getBankTransactions('org-1');

      expect(result.transactions).toEqual(mockTransactions);
      expect(result.total).toBe(2);
    });

    it('should apply filters correctly', async () => {
      const options = {
        connectionId: 'conn-1',
        status: TransactionStatus.PENDING,
        startDate: '2024-01-01',
        endDate: '2024-01-31',
        limit: 25,
        offset: 10
      };

      mockEntityManager.findAndCount.mockResolvedValue([[], 0]);

      await bankService.getBankTransactions('org-1', options);

      expect(mockEntityManager.findAndCount).toHaveBeenCalledWith(
        expect.anything(),
        {
          organization: { id: 'org-1' },
          bank_account_id: 'conn-1',
          status: TransactionStatus.PENDING,
          date: { $gte: '2024-01-01', $lte: '2024-01-31' }
        },
        {
          orderBy: { date: 'DESC', created_at: 'DESC' },
          limit: 25,
          offset: 10
        }
      );
    });
  });

  describe('updateTransactionStatus', () => {
    it('should update transaction status successfully', async () => {
      const mockTransaction = {
        id: 'txn-1',
        status: TransactionStatus.PENDING,
        updated_at: new Date()
      };

      mockEntityManager.findOneOrFail.mockResolvedValue(mockTransaction);
      mockEntityManager.persistAndFlush.mockResolvedValue(undefined);

      const result = await bankService.updateTransactionStatus('txn-1', TransactionStatus.CATEGORIZED);

      expect(result.status).toBe(TransactionStatus.CATEGORIZED);
      expect(mockEntityManager.persistAndFlush).toHaveBeenCalledWith(mockTransaction);
    });
  });

  describe('deactivateBankConnection', () => {
    it('should deactivate bank connection successfully', async () => {
      const mockConnection = {
        id: 'conn-1',
        is_active: true,
        updated_at: new Date()
      };

      mockEntityManager.findOneOrFail.mockResolvedValue(mockConnection);
      mockEntityManager.persistAndFlush.mockResolvedValue(undefined);

      const result = await bankService.deactivateBankConnection('conn-1');

      expect(result.is_active).toBe(false);
      expect(mockEntityManager.persistAndFlush).toHaveBeenCalledWith(mockConnection);
    });
  });

  describe('syncAllConnections', () => {
    it('should sync all active connections', async () => {
      const mockConnections = [
        { id: 'conn-1', bank_name: 'Bank A' },
        { id: 'conn-2', bank_name: 'Bank B' }
      ];

      mockEntityManager.find.mockResolvedValue(mockConnections);

      // Mock syncTransactions for each connection
      jest.spyOn(bankService, 'syncTransactions')
        .mockResolvedValueOnce({
          imported: 5,
          duplicates: 1,
          errors: [],
          transactions: []
        })
        .mockResolvedValueOnce({
          imported: 3,
          duplicates: 0,
          errors: ['Minor error'],
          transactions: []
        });

      const result = await bankService.syncAllConnections('org-1');

      expect(result.results).toHaveLength(2);
      expect(result.results[0].connectionId).toBe('conn-1');
      expect(result.results[0].result.imported).toBe(5);
      expect(result.results[1].connectionId).toBe('conn-2');
      expect(result.results[1].result.imported).toBe(3);
    });

    it('should handle sync errors for individual connections', async () => {
      const mockConnections = [{ id: 'conn-1', bank_name: 'Bank A' }];
      mockEntityManager.find.mockResolvedValue(mockConnections);

      jest.spyOn(bankService, 'syncTransactions')
        .mockRejectedValue(new Error('Sync failed'));

      const result = await bankService.syncAllConnections('org-1');

      expect(result.results).toHaveLength(1);
      expect(result.results[0].error).toBe('Sync failed');
      expect(result.results[0].result.imported).toBe(0);
    });
  });

  describe('helper methods', () => {
    describe('getPlaidEnvironment', () => {
      it('should return correct Plaid environment URLs', () => {
        const getPlaidEnvironment = (bankService as any).getPlaidEnvironment.bind(bankService);

        expect(getPlaidEnvironment('sandbox')).toBe('https://sandbox.plaid.com');
        expect(getPlaidEnvironment('development')).toBe('https://development.plaid.com');
        expect(getPlaidEnvironment('production')).toBe('https://production.plaid.com');
        expect(getPlaidEnvironment('invalid')).toBe('https://sandbox.plaid.com'); // Default
      });
    });

    describe('formatTransactionDescription', () => {
      it('should format transaction description correctly', () => {
        const formatTransactionDescription = (bankService as any).formatTransactionDescription.bind(bankService);

        // Test merchant name priority
        expect(formatTransactionDescription({
          merchant_name: 'Starbucks',
          name: 'STARBUCKS #123',
          original_description: 'SQ *STARBUCKS'
        })).toBe('Starbucks');

        // Test name fallback
        expect(formatTransactionDescription({
          name: 'GROCERY STORE',
          original_description: 'GROCERY PURCHASE'
        })).toBe('GROCERY STORE');

        // Test original description fallback
        expect(formatTransactionDescription({
          original_description: 'ATM WITHDRAWAL'
        })).toBe('ATM WITHDRAWAL');

        // Test unknown transaction
        expect(formatTransactionDescription({})).toBe('Unknown Transaction');
      });
    });

    describe('areTransactionsSimilar', () => {
      it('should detect similar transactions correctly', () => {
        const areTransactionsSimilar = (bankService as any).areTransactionsSimilar.bind(bankService);

        const transaction1 = {
          amount: 25.50,
          date: '2024-01-15',
          description: 'Coffee Shop'
        };

        const transaction2 = {
          amount: 25.50,
          date: '2024-01-15',
          description: 'Coffee Shop'
        };

        const transaction3 = {
          amount: 25.51,
          date: '2024-01-15',
          description: 'Coffee Shop'
        };

        const transaction4 = {
          amount: 25.50,
          date: '2024-01-17',
          description: 'Coffee Shop'
        };

        expect(areTransactionsSimilar(transaction1, transaction2)).toBe(true);
        expect(areTransactionsSimilar(transaction1, transaction3)).toBe(false); // Different amount
        expect(areTransactionsSimilar(transaction1, transaction4)).toBe(false); // Date too far apart
      });
    });

    describe('token encryption/decryption', () => {
      it('should encrypt and decrypt tokens', async () => {
        const encryptToken = (bankService as any).encryptToken.bind(bankService);
        const decryptToken = (bankService as any).decryptToken.bind(bankService);

        const originalToken = 'access-token-123';
        const encrypted = await encryptToken(originalToken);
        const decrypted = await decryptToken(encrypted);

        expect(encrypted).not.toBe(originalToken);
        expect(decrypted).toBe(originalToken);
      });
    });

    describe('generateId', () => {
      it('should generate unique IDs', () => {
        const generateId = (bankService as any).generateId.bind(bankService);
        
        const id1 = generateId();
        const id2 = generateId();
        
        expect(id1).toBeDefined();
        expect(id2).toBeDefined();
        expect(id1).not.toBe(id2);
        expect(typeof id1).toBe('string');
        expect(typeof id2).toBe('string');
      });
    });
  });
});
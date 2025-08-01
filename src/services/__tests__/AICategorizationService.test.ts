import { AICategorizationService, TransactionCategory, JournalEntrySuggestion } from '../AICategorizationService';
import { AccountType, NormalBalance, SuggestionStatus } from '../../models';

describe('AICategorizationService Unit Tests', () => {
  let aiService: AICategorizationService;
  let mockEntityManager: any;

  beforeEach(() => {
    mockEntityManager = {
      findOneOrFail: jest.fn(),
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn(),
      persistAndFlush: jest.fn(),
    };
    
    aiService = new AICategorizationService(mockEntityManager);
  });

  describe('categorizeTransaction', () => {
    const mockTransaction = {
      id: 'txn-1',
      description: 'STARBUCKS COFFEE #123',
      amount: -25.50,
      organization: { id: 'org-1' }
    };

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockTransaction);
    });

    it('should categorize coffee shop transaction correctly', async () => {
      const result = await aiService.categorizeTransaction('txn-1');
      
      expect(result.category).toBe('Meals & Entertainment');
      expect(result.confidence).toBeGreaterThan(0.7);
    });

    it('should categorize gas station transaction correctly', async () => {
      const gasTransaction = {
        ...mockTransaction,
        description: 'SHELL GAS STATION'
      };
      mockEntityManager.findOneOrFail.mockResolvedValue(gasTransaction);

      const result = await aiService.categorizeTransaction('txn-1');
      
      expect(result.category).toBe('Auto & Transport');
      expect(result.confidence).toBeGreaterThan(0.8);
    });

    it('should provide default category for unknown transactions', async () => {
      const unknownTransaction = {
        ...mockTransaction,
        description: 'UNKNOWN MERCHANT XYZ'
      };
      mockEntityManager.findOneOrFail.mockResolvedValue(unknownTransaction);

      const result = await aiService.categorizeTransaction('txn-1');
      
      expect(result.category).toContain('Expense');
      expect(result.confidence).toBeLessThan(0.5);
    });

    it('should handle positive amounts as revenue', async () => {
      const revenueTransaction = {
        ...mockTransaction,
        description: 'CLIENT PAYMENT INVOICE 123',
        amount: 1000.00
      };
      mockEntityManager.findOneOrFail.mockResolvedValue(revenueTransaction);

      const result = await aiService.categorizeTransaction('txn-1');
      
      expect(result.category).toBe('Revenue');
    });

    it('should boost confidence for larger amounts', async () => {
      const largeTransaction = {
        ...mockTransaction,
        description: 'OFFICE SUPPLIES STORE',
        amount: -1500.00
      };
      mockEntityManager.findOneOrFail.mockResolvedValue(largeTransaction);

      const result = await aiService.categorizeTransaction('txn-1');
      
      expect(result.confidence).toBeGreaterThan(0.8); // Base confidence + amount boost
    });
  });

  describe('proposeJournalEntry', () => {
    const mockTransaction = {
      id: 'txn-1',
      description: 'OFFICE SUPPLIES STORE',
      amount: -100.00,
      organization: { id: 'org-1' }
    };

    const mockAccounts = [
      {
        id: 'cash-account',
        account_name: 'Cash',
        account_type: AccountType.ASSET,
        normal_balance: NormalBalance.DEBIT
      },
      {
        id: 'supplies-account',
        account_name: 'Office Supplies',
        account_type: AccountType.EXPENSE,
        normal_balance: NormalBalance.DEBIT
      }
    ];

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockTransaction);
      mockEntityManager.find.mockResolvedValue(mockAccounts);
    });

    it('should propose correct journal entry for expense transaction', async () => {
      const result = await aiService.proposeJournalEntry('txn-1');
      
      expect(result.lines).toHaveLength(2);
      expect(result.lines[0].debit).toBe(100.00);
      expect(result.lines[1].credit).toBe(100.00);
      expect(result.confidence).toBeGreaterThan(0);
      expect(result.description).toContain('Office Supplies');
    });

    it('should propose correct journal entry for revenue transaction', async () => {
      const revenueTransaction = {
        ...mockTransaction,
        amount: 500.00,
        description: 'CLIENT PAYMENT'
      };
      mockEntityManager.findOneOrFail.mockResolvedValue(revenueTransaction);

      const revenueAccounts = [
        ...mockAccounts,
        {
          id: 'revenue-account',
          account_name: 'Service Revenue',
          account_type: AccountType.REVENUE,
          normal_balance: NormalBalance.CREDIT
        }
      ];
      mockEntityManager.find.mockResolvedValue(revenueAccounts);

      const result = await aiService.proposeJournalEntry('txn-1');
      
      expect(result.lines).toHaveLength(2);
      expect(result.lines[0].debit).toBe(500.00); // Cash debit
      expect(result.lines[1].credit).toBe(500.00); // Revenue credit
    });

    it('should throw error when appropriate accounts are not found', async () => {
      mockEntityManager.find.mockResolvedValue([]); // No accounts

      await expect(aiService.proposeJournalEntry('txn-1'))
        .rejects.toThrow('Unable to find appropriate accounts for journal entry');
    });

    it('should use provided category for journal entry', async () => {
      const customCategory: TransactionCategory = {
        category: 'Custom Category',
        confidence: 0.9
      };

      const result = await aiService.proposeJournalEntry('txn-1', customCategory);
      
      expect(result.description).toContain('Custom Category');
      expect(result.confidence).toBe(0.9);
    });
  });

  describe('createSuggestion', () => {
    const mockTransaction = {
      id: 'txn-1',
      description: 'COFFEE SHOP',
      amount: -15.00,
      organization: { id: 'org-1' }
    };

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockTransaction);
      mockEntityManager.find.mockResolvedValue([
        { id: 'cash', account_name: 'Cash', account_type: AccountType.ASSET },
        { id: 'meals', account_name: 'Meals', account_type: AccountType.EXPENSE }
      ]);
      mockEntityManager.create.mockReturnValue({ id: 'suggestion-1' });
      mockEntityManager.persistAndFlush.mockResolvedValue(undefined);
    });

    it('should create AI suggestion successfully', async () => {
      const result = await aiService.createSuggestion('txn-1');
      
      expect(result.id).toBe('suggestion-1');
      expect(mockEntityManager.create).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          bank_transaction: mockTransaction,
          status: SuggestionStatus.PENDING,
          confidence_score: expect.any(Number)
        })
      );
      expect(mockEntityManager.persistAndFlush).toHaveBeenCalled();
    });
  });

  describe('learnFromApproval', () => {
    const mockSuggestion = {
      id: 'suggestion-1',
      bank_transaction: {
        id: 'txn-1',
        description: 'COFFEE SHOP PURCHASE',
        amount: -20.00
      },
      status: SuggestionStatus.PENDING,
      updated_at: new Date()
    };

    const mockAccount = {
      id: 'meals-account',
      account_name: 'Meals & Entertainment',
      account_type: AccountType.EXPENSE
    };

    const approvedEntries = [
      { account_id: 'meals-account', debit: 20.00 },
      { account_id: 'cash-account', credit: 20.00 }
    ];

    beforeEach(() => {
      mockEntityManager.findOneOrFail
        .mockResolvedValueOnce(mockSuggestion)
        .mockResolvedValueOnce(mockAccount)
        .mockResolvedValueOnce({ id: 'cash-account', account_name: 'Cash' });
      mockEntityManager.persistAndFlush.mockResolvedValue(undefined);
    });

    it('should learn from approved entries', async () => {
      await aiService.learnFromApproval('suggestion-1', approvedEntries);
      
      expect(mockSuggestion.status).toBe(SuggestionStatus.APPROVED);
      expect(mockEntityManager.persistAndFlush).toHaveBeenCalledWith(mockSuggestion);
    });

    it('should update internal learning data', async () => {
      await aiService.learnFromApproval('suggestion-1', approvedEntries);
      
      // Test that learning data was added by checking if similar transaction gets better categorization
      const learningData = (aiService as any).learningData;
      expect(learningData.length).toBeGreaterThan(0);
      expect(learningData[0].transaction_description).toBe('COFFEE SHOP PURCHASE');
    });
  });

  describe('getPendingSuggestions', () => {
    it('should return pending suggestions for organization', async () => {
      const mockSuggestions = [
        { id: 'suggestion-1', status: SuggestionStatus.PENDING },
        { id: 'suggestion-2', status: SuggestionStatus.PENDING }
      ];

      mockEntityManager.find.mockResolvedValue(mockSuggestions);

      const result = await aiService.getPendingSuggestions('org-1');
      
      expect(result).toEqual(mockSuggestions);
      expect(mockEntityManager.find).toHaveBeenCalledWith(
        expect.anything(),
        {
          bank_transaction: { organization: { id: 'org-1' } },
          status: SuggestionStatus.PENDING
        },
        expect.objectContaining({
          populate: ['bank_transaction'],
          orderBy: { created_at: 'DESC' }
        })
      );
    });
  });

  describe('approveSuggestion', () => {
    const mockSuggestion = {
      id: 'suggestion-1',
      bank_transaction: { id: 'txn-1', description: 'Test Transaction' },
      suggested_description: 'Test Description',
      suggested_entries: [
        { account_id: 'acc-1', debit: 100 },
        { account_id: 'acc-2', credit: 100 }
      ],
      status: SuggestionStatus.PENDING
    };

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockSuggestion);
      // Mock learnFromApproval method
      jest.spyOn(aiService, 'learnFromApproval').mockResolvedValue(undefined);
    });

    it('should approve suggestion and return journal entry data', async () => {
      const result = await aiService.approveSuggestion('suggestion-1');
      
      expect(result.suggestion).toBe(mockSuggestion);
      expect(result.journalEntryData.description).toBe('Test Description');
      expect(result.journalEntryData.lines).toEqual(mockSuggestion.suggested_entries);
      expect(aiService.learnFromApproval).toHaveBeenCalledWith('suggestion-1', mockSuggestion.suggested_entries);
    });

    it('should throw error for already processed suggestion', async () => {
      const processedSuggestion = {
        ...mockSuggestion,
        status: SuggestionStatus.APPROVED
      };
      mockEntityManager.findOneOrFail.mockResolvedValue(processedSuggestion);

      await expect(aiService.approveSuggestion('suggestion-1'))
        .rejects.toThrow('Suggestion has already been processed');
    });
  });

  describe('rejectSuggestion', () => {
    const mockSuggestion = {
      id: 'suggestion-1',
      status: SuggestionStatus.PENDING,
      updated_at: new Date()
    };

    beforeEach(() => {
      mockEntityManager.findOneOrFail.mockResolvedValue(mockSuggestion);
      mockEntityManager.persistAndFlush.mockResolvedValue(undefined);
    });

    it('should reject suggestion successfully', async () => {
      const result = await aiService.rejectSuggestion('suggestion-1', 'Incorrect categorization');
      
      expect(result.status).toBe(SuggestionStatus.REJECTED);
      expect(mockEntityManager.persistAndFlush).toHaveBeenCalledWith(mockSuggestion);
    });

    it('should throw error for already processed suggestion', async () => {
      const processedSuggestion = {
        ...mockSuggestion,
        status: SuggestionStatus.APPROVED
      };
      mockEntityManager.findOneOrFail.mockResolvedValue(processedSuggestion);

      await expect(aiService.rejectSuggestion('suggestion-1'))
        .rejects.toThrow('Suggestion has already been processed');
    });
  });

  describe('getConfidenceScore', () => {
    it('should return confidence score from suggestion', () => {
      const mockSuggestion = {
        confidence_score: 0.85
      } as any;

      const result = aiService.getConfidenceScore(mockSuggestion);
      
      expect(result).toBe(0.85);
    });
  });

  describe('processAllPendingTransactions', () => {
    const mockTransactions = [
      { id: 'txn-1', description: 'Transaction 1', status: 'PENDING' },
      { id: 'txn-2', description: 'Transaction 2', status: 'PENDING' }
    ];

    beforeEach(() => {
      mockEntityManager.find.mockResolvedValue(mockTransactions);
      jest.spyOn(aiService, 'createSuggestion')
        .mockResolvedValueOnce({ id: 'suggestion-1' } as any)
        .mockResolvedValueOnce({ id: 'suggestion-2' } as any);
    });

    it('should process all pending transactions successfully', async () => {
      const result = await aiService.processAllPendingTransactions('org-1');
      
      expect(result.processed).toBe(2);
      expect(result.suggestions).toHaveLength(2);
      expect(result.errors).toHaveLength(0);
    });

    it('should handle errors during processing', async () => {
      // Reset the spy to avoid interference from previous test
      jest.restoreAllMocks();
      jest.spyOn(aiService, 'createSuggestion')
        .mockResolvedValueOnce({ id: 'suggestion-1' } as any)
        .mockRejectedValueOnce(new Error('Processing failed'));

      const result = await aiService.processAllPendingTransactions('org-1');
      
      expect(result.processed).toBe(1);
      expect(result.suggestions).toHaveLength(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toContain('Processing failed');
    });
  });

  describe('helper methods', () => {
    describe('analyzeTransactionDetails', () => {
      it('should analyze coffee shop transactions correctly', () => {
        const analyzeTransactionDetails = (aiService as any).analyzeTransactionDetails.bind(aiService);
        
        const transaction = {
          description: 'STARBUCKS COFFEE SHOP',
          amount: -25.50
        };

        const result = analyzeTransactionDetails(transaction);
        
        expect(result.category).toBe('Meals & Entertainment');
        expect(result.confidence).toBeGreaterThan(0.7);
      });

      it('should handle unknown transactions', () => {
        const analyzeTransactionDetails = (aiService as any).analyzeTransactionDetails.bind(aiService);
        
        const transaction = {
          description: 'UNKNOWN MERCHANT XYZ',
          amount: -50.00
        };

        const result = analyzeTransactionDetails(transaction);
        
        expect(result.category).toContain('Expense');
        expect(result.confidence).toBeLessThan(0.5);
      });
    });

    describe('findAccountByCategory', () => {
      it('should find account by category name similarity', () => {
        const findAccountByCategory = (aiService as any).findAccountByCategory.bind(aiService);
        
        const accounts = [
          { id: 'acc-1', account_name: 'Office Supplies', account_type: AccountType.EXPENSE },
          { id: 'acc-2', account_name: 'Meals & Entertainment', account_type: AccountType.EXPENSE },
          { id: 'acc-3', account_name: 'Cash', account_type: AccountType.ASSET }
        ];

        const result = findAccountByCategory(accounts, 'Meals & Entertainment');
        
        expect(result?.id).toBe('acc-2');
      });

      it('should fallback to expense account if no match found', () => {
        const findAccountByCategory = (aiService as any).findAccountByCategory.bind(aiService);
        
        const accounts = [
          { id: 'acc-1', account_name: 'Random Account', account_type: AccountType.EXPENSE },
          { id: 'acc-2', account_name: 'Cash', account_type: AccountType.ASSET }
        ];

        const result = findAccountByCategory(accounts, 'Unknown Category');
        
        expect(result?.account_type).toBe(AccountType.EXPENSE);
      });
    });

    describe('isTransactionSimilar', () => {
      it('should detect similar transactions by description', () => {
        const isTransactionSimilar = (aiService as any).isTransactionSimilar.bind(aiService);
        
        const transaction = { description: 'STARBUCKS COFFEE #123' };
        const learningData = { 
          transaction_description: 'STARBUCKS COFFEE #456',
          transaction_amount: 25.50,
          approved_category: 'Meals',
          approved_account_id: 'meals-acc'
        };

        const result = isTransactionSimilar(transaction, learningData);
        
        expect(result).toBe(true);
      });

      it('should detect similar transactions by merchant name', () => {
        const isTransactionSimilar = (aiService as any).isTransactionSimilar.bind(aiService);
        
        const transaction = { description: 'SHELL GAS STATION' };
        const learningData = { 
          transaction_description: 'DIFFERENT DESCRIPTION',
          merchant_name: 'SHELL',
          transaction_amount: 45.00,
          approved_category: 'Auto',
          approved_account_id: 'auto-acc'
        };

        // Mock extractMerchantName to return 'SHELL'
        jest.spyOn(aiService as any, 'extractMerchantName').mockReturnValue('SHELL');

        const result = isTransactionSimilar(transaction, learningData);
        
        expect(result).toBe(true);
      });
    });

    describe('generateId', () => {
      it('should generate unique IDs', () => {
        const generateId = (aiService as any).generateId.bind(aiService);
        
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
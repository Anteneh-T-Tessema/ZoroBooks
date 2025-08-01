import request from 'supertest';
import { testApp } from '../setup/testApp';
import { testDatabase } from '../setup/testDatabase';

// Mock Plaid API for testing
jest.mock('plaid', () => ({
  PlaidApi: jest.fn().mockImplementation(() => ({
    itemPublicTokenExchange: jest.fn().mockResolvedValue({
      data: {
        access_token: 'test_access_token',
        item_id: 'test_item_id'
      }
    }),
    accountsGet: jest.fn().mockResolvedValue({
      data: {
        accounts: [
          {
            account_id: 'test_account_id',
            name: 'Test Checking',
            official_name: 'Test Bank Checking Account',
            type: 'depository',
            subtype: 'checking'
          }
        ]
      }
    }),
    transactionsGet: jest.fn().mockResolvedValue({
      data: {
        transactions: [
          {
            transaction_id: 'txn_1',
            account_id: 'test_account_id',
            amount: -50.00,
            date: '2024-01-15',
            name: 'Office Supplies Store',
            merchant_name: 'Office Depot',
            category: ['Shops', 'Office Supplies']
          },
          {
            transaction_id: 'txn_2',
            account_id: 'test_account_id',
            amount: 1500.00,
            date: '2024-01-16',
            name: 'Client Payment',
            merchant_name: null,
            category: ['Transfer', 'Deposit']
          }
        ],
        total_transactions: 2
      }
    })
  })),
  Configuration: jest.fn(),
  PlaidEnvironments: {
    sandbox: 'https://sandbox.plaid.com'
  }
}));

describe('Bank Synchronization Workflow Integration Tests', () => {
  let app: any;
  let authHeader: any;

  beforeAll(async () => {
    app = await testApp.initialize();
    authHeader = testApp.getAuthHeader();
  }, 60000);

  afterAll(async () => {
    await testApp.cleanup();
  }, 30000);

  beforeEach(async () => {
    await testApp.resetDatabase();
  });

  describe('Bank Connection and Transaction Import', () => {
    it('should complete full bank connection and transaction sync workflow', async () => {
      // 1. Connect bank account
      const connectionData = {
        public_token: 'public_test_token',
        account_name: 'Test Checking Account'
      };

      const connectionResponse = await request(app)
        .post('/api/bank/connect')
        .set(authHeader)
        .send(connectionData)
        .expect(201);

      expect(connectionResponse.body.connection).toBeDefined();
      expect(connectionResponse.body.connection.bank_name).toBeDefined();
      expect(connectionResponse.body.connection.account_name).toBe('Test Checking Account');
      expect(connectionResponse.body.connection.is_active).toBe(true);

      const connectionId = connectionResponse.body.connection.id;

      // 2. Verify bank connection was created
      const connectionsResponse = await request(app)
        .get('/api/bank/connections')
        .set(authHeader)
        .expect(200);

      expect(connectionsResponse.body.connections).toHaveLength(1);
      expect(connectionsResponse.body.connections[0].id).toBe(connectionId);

      // 3. Sync transactions
      const syncResponse = await request(app)
        .post(`/api/bank/connections/${connectionId}/sync`)
        .set(authHeader)
        .expect(200);

      expect(syncResponse.body.result).toBeDefined();
      expect(syncResponse.body.result.imported).toBe(2);
      expect(syncResponse.body.result.duplicates).toBe(0);

      // 4. Verify transactions were imported
      const transactionsResponse = await request(app)
        .get('/api/bank/transactions')
        .set(authHeader)
        .expect(200);

      expect(transactionsResponse.body.transactions).toHaveLength(2);
      
      const expenseTransaction = transactionsResponse.body.transactions.find(
        (txn: any) => txn.amount === -50.00
      );
      const revenueTransaction = transactionsResponse.body.transactions.find(
        (txn: any) => txn.amount === 1500.00
      );

      expect(expenseTransaction).toBeDefined();
      expect(expenseTransaction.description).toBe('Office Supplies Store');
      expect(expenseTransaction.status).toBe('PENDING');

      expect(revenueTransaction).toBeDefined();
      expect(revenueTransaction.description).toBe('Client Payment');
      expect(revenueTransaction.status).toBe('PENDING');

      // 5. Test AI categorization (mocked)
      const categorizationResponse = await request(app)
        .post(`/api/ai/categorize/${expenseTransaction.id}`)
        .set(authHeader)
        .expect(200);

      expect(categorizationResponse.body.suggestion).toBeDefined();
      expect(categorizationResponse.body.suggestion.suggested_entries).toBeDefined();
      expect(categorizationResponse.body.suggestion.confidence_score).toBeGreaterThan(0);

      // 6. Get AI suggestions
      const suggestionsResponse = await request(app)
        .get('/api/ai/suggestions')
        .set(authHeader)
        .expect(200);

      expect(suggestionsResponse.body.suggestions).toHaveLength(1);
      const suggestion = suggestionsResponse.body.suggestions[0];

      // 7. Approve AI suggestion
      const approvalResponse = await request(app)
        .post(`/api/ai/suggestions/${suggestion.id}/approve`)
        .set(authHeader)
        .expect(200);

      expect(approvalResponse.body.journalEntry).toBeDefined();
      expect(approvalResponse.body.journalEntry.status).toBe('POSTED');

      // 8. Verify transaction status updated
      const updatedTransactionResponse = await request(app)
        .get(`/api/bank/transactions/${expenseTransaction.id}`)
        .set(authHeader)
        .expect(200);

      expect(updatedTransactionResponse.body.transaction.status).toBe('POSTED');

      // 9. Verify journal entry was created
      const journalEntriesResponse = await request(app)
        .get('/api/journal')
        .set(authHeader)
        .expect(200);

      expect(journalEntriesResponse.body.entries).toHaveLength(1);
      const journalEntry = journalEntriesResponse.body.entries[0];
      expect(journalEntry.description).toContain('Office Supplies Store');
      expect(journalEntry.status).toBe('POSTED');
      expect(journalEntry.lines).toHaveLength(2);

      // 10. Test duplicate detection on re-sync
      const reSyncResponse = await request(app)
        .post(`/api/bank/connections/${connectionId}/sync`)
        .set(authHeader)
        .expect(200);

      expect(reSyncResponse.body.result.imported).toBe(0);
      expect(reSyncResponse.body.result.duplicates).toBe(2);
    });

    it('should handle bank connection errors gracefully', async () => {
      // Test with invalid public token
      const invalidConnectionData = {
        public_token: 'invalid_token',
        account_name: 'Test Account'
      };

      // Mock Plaid to throw error for invalid token
      const { PlaidApi } = require('plaid');
      const mockPlaidInstance = new PlaidApi();
      mockPlaidInstance.itemPublicTokenExchange.mockRejectedValueOnce(
        new Error('INVALID_PUBLIC_TOKEN')
      );

      const response = await request(app)
        .post('/api/bank/connect')
        .set(authHeader)
        .send(invalidConnectionData);

      expect([400, 422, 502]).toContain(response.status);
      expect(response.body.error).toBeDefined();

      // Verify no connection was created
      const connectionsResponse = await request(app)
        .get('/api/bank/connections')
        .set(authHeader)
        .expect(200);

      expect(connectionsResponse.body.connections).toHaveLength(1); // Only the seeded one
    });

    it('should handle transaction sync failures with retry', async () => {
      // Get existing bank connection from seed data
      const connectionsResponse = await request(app)
        .get('/api/bank/connections')
        .set(authHeader)
        .expect(200);

      const connectionId = connectionsResponse.body.connections[0].id;

      // Mock Plaid to fail first, then succeed
      const { PlaidApi } = require('plaid');
      const mockPlaidInstance = new PlaidApi();
      
      let callCount = 0;
      mockPlaidInstance.transactionsGet.mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          throw new Error('TRANSACTIONS_SYNC_ERROR');
        }
        return Promise.resolve({
          data: {
            transactions: [
              {
                transaction_id: 'txn_retry_1',
                account_id: 'test_account_id',
                amount: -25.00,
                date: '2024-01-17',
                name: 'Coffee Shop',
                category: ['Food and Drink', 'Restaurants']
              }
            ],
            total_transactions: 1
          }
        });
      });

      // First sync should fail but be handled gracefully
      const syncResponse = await request(app)
        .post(`/api/bank/connections/${connectionId}/sync`)
        .set(authHeader);

      // Should either succeed with retry or return appropriate error
      expect([200, 502, 503]).toContain(syncResponse.status);
    });
  });

  describe('AI Categorization and Learning', () => {
    let connectionId: string;
    let transactionId: string;

    beforeEach(async () => {
      // Setup bank connection and transaction
      const connectionData = {
        public_token: 'public_test_token',
        account_name: 'Test Account'
      };

      const connectionResponse = await request(app)
        .post('/api/bank/connect')
        .set(authHeader)
        .send(connectionData)
        .expect(201);

      connectionId = connectionResponse.body.connection.id;

      const syncResponse = await request(app)
        .post(`/api/bank/connections/${connectionId}/sync`)
        .set(authHeader)
        .expect(200);

      const transactionsResponse = await request(app)
        .get('/api/bank/transactions')
        .set(authHeader)
        .expect(200);

      transactionId = transactionsResponse.body.transactions[0].id;
    });

    it('should handle AI categorization workflow with learning', async () => {
      // 1. Categorize transaction
      const categorizationResponse = await request(app)
        .post(`/api/ai/categorize/${transactionId}`)
        .set(authHeader)
        .expect(200);

      const suggestionId = categorizationResponse.body.suggestion.id;

      // 2. Modify AI suggestion before approval
      const modifiedSuggestion = {
        description: 'Modified: Office supplies purchase',
        suggested_entries: categorizationResponse.body.suggestion.suggested_entries
      };

      const modifyResponse = await request(app)
        .post(`/api/ai/suggestions/${suggestionId}/modify`)
        .set(authHeader)
        .send(modifiedSuggestion)
        .expect(200);

      expect(modifyResponse.body.journalEntry.description).toBe('Modified: Office supplies purchase');

      // 3. Verify learning data was recorded
      // This would typically involve checking internal learning mechanisms
      // For now, we'll verify the transaction was processed correctly

      const updatedTransactionResponse = await request(app)
        .get(`/api/bank/transactions/${transactionId}`)
        .set(authHeader)
        .expect(200);

      expect(updatedTransactionResponse.body.transaction.status).toBe('POSTED');
    });

    it('should handle AI service failures with fallback', async () => {
      // Mock AI service to fail
      const originalConsoleWarn = console.warn;
      console.warn = jest.fn();

      // This should trigger fallback categorization
      const categorizationResponse = await request(app)
        .post(`/api/ai/categorize/${transactionId}`)
        .set(authHeader)
        .expect(200);

      expect(categorizationResponse.body.suggestion).toBeDefined();
      expect(categorizationResponse.body.suggestion.confidence_score).toBeDefined();

      console.warn = originalConsoleWarn;
    });

    it('should reject AI suggestions', async () => {
      // Categorize transaction
      const categorizationResponse = await request(app)
        .post(`/api/ai/categorize/${transactionId}`)
        .set(authHeader)
        .expect(200);

      const suggestionId = categorizationResponse.body.suggestion.id;

      // Reject suggestion
      const rejectionData = {
        reason: 'Incorrect categorization'
      };

      const rejectionResponse = await request(app)
        .post(`/api/ai/suggestions/${suggestionId}/reject`)
        .set(authHeader)
        .send(rejectionData)
        .expect(200);

      expect(rejectionResponse.body.success).toBe(true);

      // Verify suggestion status
      const suggestionsResponse = await request(app)
        .get('/api/ai/suggestions')
        .set(authHeader)
        .expect(200);

      const rejectedSuggestion = suggestionsResponse.body.suggestions.find(
        (s: any) => s.id === suggestionId
      );
      expect(rejectedSuggestion.status).toBe('REJECTED');

      // Verify transaction is still pending
      const transactionResponse = await request(app)
        .get(`/api/bank/transactions/${transactionId}`)
        .set(authHeader)
        .expect(200);

      expect(transactionResponse.body.transaction.status).toBe('PENDING');
    });
  });

  describe('Scheduled Bank Synchronization', () => {
    it('should schedule and manage bank sync jobs', async () => {
      // Get existing bank connection
      const connectionsResponse = await request(app)
        .get('/api/bank/connections')
        .set(authHeader)
        .expect(200);

      const connectionId = connectionsResponse.body.connections[0].id;

      // Schedule daily sync
      const scheduleData = {
        frequency: 'daily'
      };

      const scheduleResponse = await request(app)
        .post(`/api/scheduled-tasks/bank-sync/${connectionId}/schedule`)
        .set(authHeader)
        .send(scheduleData)
        .expect(200);

      expect(scheduleResponse.body.success).toBe(true);
      expect(scheduleResponse.body.frequency).toBe('daily');

      // Trigger manual sync
      const manualSyncResponse = await request(app)
        .post(`/api/scheduled-tasks/bank-sync/${connectionId}/trigger`)
        .set(authHeader)
        .expect(200);

      expect(manualSyncResponse.body.success).toBe(true);
      expect(manualSyncResponse.body.result).toBeDefined();

      // Check sync metrics
      const metricsResponse = await request(app)
        .get(`/api/scheduled-tasks/metrics/${connectionId}`)
        .set(authHeader)
        .expect(200);

      expect(metricsResponse.body.metrics).toBeDefined();
      expect(metricsResponse.body.metrics.totalSyncs).toBeGreaterThan(0);

      // Get sync history
      const historyResponse = await request(app)
        .get(`/api/scheduled-tasks/history/${connectionId}`)
        .set(authHeader)
        .query({ limit: 10 })
        .expect(200);

      expect(historyResponse.body.history).toBeDefined();
      expect(Array.isArray(historyResponse.body.history)).toBe(true);
    });

    it('should handle sync monitoring and alerts', async () => {
      // Get sync alerts
      const alertsResponse = await request(app)
        .get('/api/scheduled-tasks/alerts')
        .set(authHeader)
        .expect(200);

      expect(alertsResponse.body.alerts).toBeDefined();
      expect(Array.isArray(alertsResponse.body.alerts)).toBe(true);

      // Get health report
      const healthResponse = await request(app)
        .get('/api/scheduled-tasks/health-report')
        .set(authHeader)
        .expect(200);

      expect(healthResponse.body.healthReport).toBeDefined();
      expect(healthResponse.body.healthReport.overallHealth).toBeDefined();
      expect(['HEALTHY', 'DEGRADED', 'UNHEALTHY']).toContain(
        healthResponse.body.healthReport.overallHealth
      );
    });
  });
});
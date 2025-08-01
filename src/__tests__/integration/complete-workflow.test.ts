import request from 'supertest';
import { testApp } from '../setup/testApp';
import { testDatabase } from '../setup/testDatabase';

describe('Complete Workflow Integration Tests', () => {
  let app: any;
  let authHeader: any;

  beforeAll(async () => {
    app = await testApp.initialize();
    authHeader = testApp.getAuthHeader();
  }, 60000); // Increase timeout for container startup

  afterAll(async () => {
    await testApp.cleanup();
  }, 30000);

  beforeEach(async () => {
    await testApp.resetDatabase();
  });

  describe('Complete Double-Entry Bookkeeping Workflow', () => {
    it('should complete full accounting workflow from bank sync to financial reports', async () => {
      // 1. Verify initial chart of accounts
      const accountsResponse = await request(app)
        .get('/api/accounts')
        .set(authHeader)
        .expect(200);

      expect(accountsResponse.body.accounts).toHaveLength(3);
      const cashAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Cash');
      const revenueAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Service Revenue');
      const expenseAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Office Supplies');

      expect(cashAccount).toBeDefined();
      expect(revenueAccount).toBeDefined();
      expect(expenseAccount).toBeDefined();

      // 2. Create manual journal entry (revenue transaction)
      const journalEntryData = {
        description: 'Service revenue for client work',
        lines: [
          {
            account_id: cashAccount.id,
            debit: 1500.00,
            credit: 0
          },
          {
            account_id: revenueAccount.id,
            debit: 0,
            credit: 1500.00
          }
        ]
      };

      const journalResponse = await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(journalEntryData)
        .expect(201);

      expect(journalResponse.body.entry).toBeDefined();
      expect(journalResponse.body.entry.description).toBe('Service revenue for client work');
      expect(journalResponse.body.entry.lines).toHaveLength(2);

      const entryId = journalResponse.body.entry.id;

      // 3. Post the journal entry
      await request(app)
        .post(`/api/journal/${entryId}/post`)
        .set(authHeader)
        .expect(200);

      // 4. Verify journal entry is posted
      const postedEntryResponse = await request(app)
        .get(`/api/journal/${entryId}`)
        .set(authHeader)
        .expect(200);

      expect(postedEntryResponse.body.entry.status).toBe('POSTED');

      // 5. Create expense journal entry
      const expenseEntryData = {
        description: 'Office supplies purchase',
        lines: [
          {
            account_id: expenseAccount.id,
            debit: 250.00,
            credit: 0
          },
          {
            account_id: cashAccount.id,
            debit: 0,
            credit: 250.00
          }
        ]
      };

      const expenseResponse = await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(expenseEntryData)
        .expect(201);

      const expenseEntryId = expenseResponse.body.entry.id;

      // Post expense entry
      await request(app)
        .post(`/api/journal/${expenseEntryId}/post`)
        .set(authHeader)
        .expect(200);

      // 6. Generate trial balance
      const trialBalanceResponse = await request(app)
        .get('/api/journal/reports/trial-balance')
        .set(authHeader)
        .expect(200);

      expect(trialBalanceResponse.body.trialBalance).toBeDefined();
      expect(trialBalanceResponse.body.trialBalance.accounts).toHaveLength(3);
      expect(trialBalanceResponse.body.trialBalance.totalDebits).toBe(1750.00);
      expect(trialBalanceResponse.body.trialBalance.totalCredits).toBe(1750.00);
      expect(trialBalanceResponse.body.trialBalance.isBalanced).toBe(true);

      // 7. Generate Income Statement
      const incomeStatementResponse = await request(app)
        .get('/api/reports/income-statement')
        .set(authHeader)
        .query({
          startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          endDate: new Date().toISOString().split('T')[0]
        })
        .expect(200);

      expect(incomeStatementResponse.body.statement).toBeDefined();
      expect(incomeStatementResponse.body.statement.totalRevenue).toBe(1500.00);
      expect(incomeStatementResponse.body.statement.totalExpenses).toBe(250.00);
      expect(incomeStatementResponse.body.statement.netIncome).toBe(1250.00);

      // 8. Generate Balance Sheet
      const balanceSheetResponse = await request(app)
        .get('/api/reports/balance-sheet')
        .set(authHeader)
        .query({
          asOfDate: new Date().toISOString().split('T')[0]
        })
        .expect(200);

      expect(balanceSheetResponse.body.statement).toBeDefined();
      expect(balanceSheetResponse.body.statement.totalAssets).toBe(1250.00); // Cash: 1500 - 250
      expect(balanceSheetResponse.body.statement.totalLiabilities).toBe(0);
      expect(balanceSheetResponse.body.statement.totalEquity).toBe(1250.00);
      expect(balanceSheetResponse.body.statement.isBalanced).toBe(true);

      // 9. Verify general ledger entries
      const ledgerResponse = await request(app)
        .get(`/api/journal/accounts/${cashAccount.id}/ledger`)
        .set(authHeader)
        .expect(200);

      expect(ledgerResponse.body.entries).toHaveLength(2);
      
      // Cash account should have debit of 1500 and credit of 250
      const debitEntry = ledgerResponse.body.entries.find((entry: any) => entry.debit > 0);
      const creditEntry = ledgerResponse.body.entries.find((entry: any) => entry.credit > 0);
      
      expect(debitEntry.debit).toBe(1500.00);
      expect(creditEntry.credit).toBe(250.00);
    }, 30000);

    it('should handle journal entry validation and error cases', async () => {
      const accountsResponse = await request(app)
        .get('/api/accounts')
        .set(authHeader)
        .expect(200);

      const cashAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Cash');

      // Test unbalanced journal entry
      const unbalancedEntry = {
        description: 'Unbalanced entry',
        lines: [
          {
            account_id: cashAccount.id,
            debit: 1000.00,
            credit: 0
          },
          {
            account_id: cashAccount.id,
            debit: 0,
            credit: 500.00 // Doesn't balance
          }
        ]
      };

      await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(unbalancedEntry)
        .expect(422); // Should reject unbalanced entry

      // Test empty journal entry
      const emptyEntry = {
        description: 'Empty entry',
        lines: []
      };

      await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(emptyEntry)
        .expect(400); // Should reject empty entry

      // Test journal entry with invalid account
      const invalidAccountEntry = {
        description: 'Invalid account entry',
        lines: [
          {
            account_id: 'non-existent-account',
            debit: 100.00,
            credit: 0
          },
          {
            account_id: cashAccount.id,
            debit: 0,
            credit: 100.00
          }
        ]
      };

      await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(invalidAccountEntry)
        .expect(404); // Should reject invalid account
    });

    it('should handle journal entry reversal workflow', async () => {
      const accountsResponse = await request(app)
        .get('/api/accounts')
        .set(authHeader)
        .expect(200);

      const cashAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Cash');
      const revenueAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Service Revenue');

      // Create and post journal entry
      const journalEntryData = {
        description: 'Entry to be reversed',
        lines: [
          {
            account_id: cashAccount.id,
            debit: 500.00,
            credit: 0
          },
          {
            account_id: revenueAccount.id,
            debit: 0,
            credit: 500.00
          }
        ]
      };

      const journalResponse = await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(journalEntryData)
        .expect(201);

      const entryId = journalResponse.body.entry.id;

      // Post the entry
      await request(app)
        .post(`/api/journal/${entryId}/post`)
        .set(authHeader)
        .expect(200);

      // Reverse the entry
      const reversalData = {
        reason: 'Correction needed'
      };

      const reversalResponse = await request(app)
        .post(`/api/journal/${entryId}/reverse`)
        .set(authHeader)
        .send(reversalData)
        .expect(200);

      expect(reversalResponse.body.reversalEntry).toBeDefined();
      expect(reversalResponse.body.reversalEntry.description).toContain('REVERSAL');

      // Verify original entry is marked as reversed
      const originalEntryResponse = await request(app)
        .get(`/api/journal/${entryId}`)
        .set(authHeader)
        .expect(200);

      expect(originalEntryResponse.body.entry.status).toBe('REVERSED');

      // Verify reversal entry exists and is posted
      const reversalEntryId = reversalResponse.body.reversalEntry.id;
      const reversalEntryResponse = await request(app)
        .get(`/api/journal/${reversalEntryId}`)
        .set(authHeader)
        .expect(200);

      expect(reversalEntryResponse.body.entry.status).toBe('POSTED');
      expect(reversalEntryResponse.body.entry.lines).toHaveLength(2);

      // Verify reversal entry has opposite amounts
      const originalLines = journalResponse.body.entry.lines;
      const reversalLines = reversalEntryResponse.body.entry.lines;

      originalLines.forEach((originalLine: any) => {
        const correspondingReversalLine = reversalLines.find((line: any) => 
          line.account_id === originalLine.account_id
        );
        
        expect(correspondingReversalLine).toBeDefined();
        expect(correspondingReversalLine.debit).toBe(originalLine.credit);
        expect(correspondingReversalLine.credit).toBe(originalLine.debit);
      });
    });
  });

  describe('Multi-tenant Data Isolation', () => {
    it('should enforce organization-level data isolation', async () => {
      // Create second organization data
      const orm = testApp.getORM();
      const em = orm.em.fork();

      const { Organization } = await import('../../models/Organization');
      const { User } = await import('../../models/User');
      const { ChartOfAccount, AccountType, NormalBalance } = await import('../../models/ChartOfAccount');

      const org2 = em.create(Organization, {
        id: 'test-org-456',
        name: 'Second Organization',
        created_at: new Date(),
        updated_at: new Date()
      });

      const user2 = em.create(User, {
        id: 'test-user-456',
        email: 'test2@example.com',
        password_hash: 'hashed_password',
        role: 'admin',
        organization: org2,
        created_at: new Date(),
        updated_at: new Date()
      });

      const account2 = em.create(ChartOfAccount, {
        id: 'acc-cash-002',
        organization: org2,
        account_name: 'Cash - Org 2',
        account_type: AccountType.ASSET,
        account_code: '1000',
        normal_balance: NormalBalance.DEBIT,
        is_active: true,
        created_at: new Date(),
        updated_at: new Date()
      });

      await em.persistAndFlush([org2, user2, account2]);

      // Get auth headers for both organizations
      const org1AuthHeader = testApp.getAuthHeader('test-user-123', 'test-org-123');
      const org2AuthHeader = testApp.getAuthHeader('test-user-456', 'test-org-456');

      // Org 1 should only see their accounts
      const org1AccountsResponse = await request(app)
        .get('/api/accounts')
        .set(org1AuthHeader)
        .expect(200);

      expect(org1AccountsResponse.body.accounts).toHaveLength(3);
      expect(org1AccountsResponse.body.accounts.every((acc: any) => 
        acc.account_name !== 'Cash - Org 2'
      )).toBe(true);

      // Org 2 should only see their accounts
      const org2AccountsResponse = await request(app)
        .get('/api/accounts')
        .set(org2AuthHeader)
        .expect(200);

      expect(org2AccountsResponse.body.accounts).toHaveLength(1);
      expect(org2AccountsResponse.body.accounts[0].account_name).toBe('Cash - Org 2');

      // Org 1 should not be able to access Org 2's account directly
      await request(app)
        .get(`/api/accounts/${account2.id}`)
        .set(org1AuthHeader)
        .expect(404); // Should not find account from different org

      // Org 2 should not be able to access Org 1's accounts
      const org1CashAccount = org1AccountsResponse.body.accounts.find((acc: any) => 
        acc.account_name === 'Cash'
      );

      await request(app)
        .get(`/api/accounts/${org1CashAccount.id}`)
        .set(org2AuthHeader)
        .expect(404); // Should not find account from different org
    });

    it('should isolate journal entries between organizations', async () => {
      // Setup second organization (reuse from previous test setup)
      const orm = testApp.getORM();
      const em = orm.em.fork();

      const { Organization } = await import('../../models/Organization');
      const { User } = await import('../../models/User');
      const { ChartOfAccount, AccountType, NormalBalance } = await import('../../models/ChartOfAccount');

      const org2 = em.create(Organization, {
        id: 'test-org-456',
        name: 'Second Organization',
        created_at: new Date(),
        updated_at: new Date()
      });

      const user2 = em.create(User, {
        id: 'test-user-456',
        email: 'test2@example.com',
        password_hash: 'hashed_password',
        role: 'admin',
        organization: org2,
        created_at: new Date(),
        updated_at: new Date()
      });

      const cashAccount2 = em.create(ChartOfAccount, {
        id: 'acc-cash-002',
        organization: org2,
        account_name: 'Cash',
        account_type: AccountType.ASSET,
        account_code: '1000',
        normal_balance: NormalBalance.DEBIT,
        is_active: true,
        created_at: new Date(),
        updated_at: new Date()
      });

      const revenueAccount2 = em.create(ChartOfAccount, {
        id: 'acc-revenue-002',
        organization: org2,
        account_name: 'Service Revenue',
        account_type: AccountType.REVENUE,
        account_code: '4000',
        normal_balance: NormalBalance.CREDIT,
        is_active: true,
        created_at: new Date(),
        updated_at: new Date()
      });

      await em.persistAndFlush([org2, user2, cashAccount2, revenueAccount2]);

      const org1AuthHeader = testApp.getAuthHeader('test-user-123', 'test-org-123');
      const org2AuthHeader = testApp.getAuthHeader('test-user-456', 'test-org-456');

      // Create journal entry for Org 1
      const org1Accounts = await request(app)
        .get('/api/accounts')
        .set(org1AuthHeader)
        .expect(200);

      const org1Cash = org1Accounts.body.accounts.find((acc: any) => acc.account_name === 'Cash');
      const org1Revenue = org1Accounts.body.accounts.find((acc: any) => acc.account_name === 'Service Revenue');

      const org1JournalEntry = {
        description: 'Org 1 Revenue',
        lines: [
          { account_id: org1Cash.id, debit: 1000.00, credit: 0 },
          { account_id: org1Revenue.id, debit: 0, credit: 1000.00 }
        ]
      };

      const org1EntryResponse = await request(app)
        .post('/api/journal')
        .set(org1AuthHeader)
        .send(org1JournalEntry)
        .expect(201);

      // Create journal entry for Org 2
      const org2JournalEntry = {
        description: 'Org 2 Revenue',
        lines: [
          { account_id: cashAccount2.id, debit: 2000.00, credit: 0 },
          { account_id: revenueAccount2.id, debit: 0, credit: 2000.00 }
        ]
      };

      const org2EntryResponse = await request(app)
        .post('/api/journal')
        .set(org2AuthHeader)
        .send(org2JournalEntry)
        .expect(201);

      // Org 1 should only see their journal entries
      const org1EntriesResponse = await request(app)
        .get('/api/journal')
        .set(org1AuthHeader)
        .expect(200);

      expect(org1EntriesResponse.body.entries).toHaveLength(1);
      expect(org1EntriesResponse.body.entries[0].description).toBe('Org 1 Revenue');

      // Org 2 should only see their journal entries
      const org2EntriesResponse = await request(app)
        .get('/api/journal')
        .set(org2AuthHeader)
        .expect(200);

      expect(org2EntriesResponse.body.entries).toHaveLength(1);
      expect(org2EntriesResponse.body.entries[0].description).toBe('Org 2 Revenue');

      // Org 1 should not be able to access Org 2's journal entry
      await request(app)
        .get(`/api/journal/${org2EntryResponse.body.entry.id}`)
        .set(org1AuthHeader)
        .expect(404);

      // Org 2 should not be able to access Org 1's journal entry
      await request(app)
        .get(`/api/journal/${org1EntryResponse.body.entry.id}`)
        .set(org2AuthHeader)
        .expect(404);
    });
  });

  describe('Error Handling and Recovery', () => {
    it('should handle database transaction failures gracefully', async () => {
      const accountsResponse = await request(app)
        .get('/api/accounts')
        .set(authHeader)
        .expect(200);

      const cashAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Cash');

      // Attempt to create journal entry with invalid data that should cause transaction rollback
      const invalidEntry = {
        description: 'Invalid entry with extremely long description that exceeds database field limits and should cause a database error during transaction processing, testing our error handling and transaction rollback capabilities in the system',
        lines: [
          {
            account_id: cashAccount.id,
            debit: 1000.00,
            credit: 0
          },
          {
            account_id: cashAccount.id,
            debit: 0,
            credit: 1000.00
          }
        ]
      };

      // This should fail gracefully without corrupting data
      const response = await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(invalidEntry);

      // Should return appropriate error status
      expect([400, 422, 500]).toContain(response.status);

      // Verify no partial data was saved
      const entriesResponse = await request(app)
        .get('/api/journal')
        .set(authHeader)
        .expect(200);

      expect(entriesResponse.body.entries).toHaveLength(0);
    });

    it('should handle concurrent journal entry creation', async () => {
      const accountsResponse = await request(app)
        .get('/api/accounts')
        .set(authHeader)
        .expect(200);

      const cashAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Cash');
      const revenueAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Service Revenue');

      // Create multiple concurrent journal entries
      const entryPromises = Array.from({ length: 5 }, (_, i) => {
        const entryData = {
          description: `Concurrent entry ${i + 1}`,
          lines: [
            {
              account_id: cashAccount.id,
              debit: 100.00 * (i + 1),
              credit: 0
            },
            {
              account_id: revenueAccount.id,
              debit: 0,
              credit: 100.00 * (i + 1)
            }
          ]
        };

        return request(app)
          .post('/api/journal')
          .set(authHeader)
          .send(entryData);
      });

      const responses = await Promise.all(entryPromises);

      // All entries should be created successfully
      responses.forEach(response => {
        expect(response.status).toBe(201);
      });

      // Verify all entries were saved
      const entriesResponse = await request(app)
        .get('/api/journal')
        .set(authHeader)
        .expect(200);

      expect(entriesResponse.body.entries).toHaveLength(5);
    });
  });
});
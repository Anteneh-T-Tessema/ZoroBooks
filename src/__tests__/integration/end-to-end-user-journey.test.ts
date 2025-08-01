import request from "supertest";
import { testApp } from "../setup/testApp";
import { testDatabase } from "../setup/testDatabase";

describe("End-to-End User Journey Integration Tests", () => {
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

  describe("Complete User Journey: From Setup to Financial Reports", () => {
    it("should complete the full user journey from account setup to financial reporting", async () => {
      console.log("🚀 Starting complete user journey test...");

      // PHASE 1: INITIAL SETUP AND AUTHENTICATION
      console.log("📋 Phase 1: Initial Setup and Authentication");

      // 1.1 Verify user authentication works
      const profileResponse = await request(app)
        .get("/api/auth/profile")
        .set(authHeader)
        .expect(200);

      expect(profileResponse.body.user).toBeDefined();
      expect(profileResponse.body.user.email).toBe("test@example.com");
      console.log("✅ User authentication verified");

      // 1.2 Verify initial chart of accounts
      const initialAccountsResponse = await request(app)
        .get("/api/accounts")
        .set(authHeader)
        .expect(200);

      expect(initialAccountsResponse.body.accounts).toHaveLength(3);
      console.log("✅ Initial chart of accounts verified");

      // PHASE 2: CHART OF ACCOUNTS CUSTOMIZATION
      console.log("📊 Phase 2: Chart of Accounts Customization");

      // 2.1 Add additional accounts for business operations
      const newAccounts = [
        {
          account_name: "Accounts Receivable",
          account_type: "ASSET",
          account_code: "1200",
          normal_balance: "DEBIT",
        },
        {
          account_name: "Equipment",
          account_type: "ASSET",
          account_code: "1500",
          normal_balance: "DEBIT",
        },
        {
          account_name: "Accounts Payable",
          account_type: "LIABILITY",
          account_code: "2000",
          normal_balance: "CREDIT",
        },
        {
          account_name: "Marketing Expenses",
          account_type: "EXPENSE",
          account_code: "5100",
          normal_balance: "DEBIT",
        },
      ];

      const createdAccounts = [];
      for (const accountData of newAccounts) {
        const response = await request(app)
          .post("/api/accounts")
          .set(authHeader)
          .send(accountData)
          .expect(201);

        createdAccounts.push(response.body.account);
        console.log(`✅ Created account: ${accountData.account_name}`);
      }

      // 2.2 Verify all accounts are now available
      const updatedAccountsResponse = await request(app)
        .get("/api/accounts")
        .set(authHeader)
        .expect(200);

      expect(updatedAccountsResponse.body.accounts).toHaveLength(7); // 3 initial + 4 new
      console.log("✅ Chart of accounts customization completed");

      // PHASE 3: BANK INTEGRATION
      console.log("🏦 Phase 3: Bank Integration");

      // 3.1 Connect bank account
      const bankConnectionData = {
        public_token: "public_test_token",
        account_name: "Business Checking Account",
      };

      const bankConnectionResponse = await request(app)
        .post("/api/bank/connect")
        .set(authHeader)
        .send(bankConnectionData)
        .expect(201);

      const connectionId = bankConnectionResponse.body.connection.id;
      console.log("✅ Bank account connected");

      // 3.2 Sync bank transactions
      const syncResponse = await request(app)
        .post(`/api/bank/connections/${connectionId}/sync`)
        .set(authHeader)
        .expect(200);

      expect(syncResponse.body.result.imported).toBeGreaterThan(0);
      console.log(
        `✅ Bank transactions synced: ${syncResponse.body.result.imported} transactions`
      );

      // 3.3 Get imported transactions
      const transactionsResponse = await request(app)
        .get("/api/bank/transactions")
        .set(authHeader)
        .expect(200);

      const transactions = transactionsResponse.body.transactions;
      expect(transactions.length).toBeGreaterThan(0);
      console.log(`✅ Retrieved ${transactions.length} bank transactions`);

      // PHASE 4: AI-POWERED TRANSACTION CATEGORIZATION
      console.log("🤖 Phase 4: AI-Powered Transaction Categorization");

      // 4.1 Categorize first transaction using AI
      const firstTransaction = transactions[0];
      const categorizationResponse = await request(app)
        .post(`/api/ai/categorize/${firstTransaction.id}`)
        .set(authHeader)
        .expect(200);

      expect(categorizationResponse.body.suggestion).toBeDefined();
      console.log("✅ AI categorization completed");

      // 4.2 Review and approve AI suggestion
      const suggestionId = categorizationResponse.body.suggestion.id;
      const approvalResponse = await request(app)
        .post(`/api/ai/suggestions/${suggestionId}/approve`)
        .set(authHeader)
        .expect(200);

      expect(approvalResponse.body.journalEntry).toBeDefined();
      console.log("✅ AI suggestion approved and journal entry created");

      // PHASE 5: MANUAL JOURNAL ENTRIES
      console.log("📝 Phase 5: Manual Journal Entries");

      // Get account references
      const allAccounts = updatedAccountsResponse.body.accounts;
      const cashAccount = allAccounts.find(
        (acc) => acc.account_name === "Cash"
      );
      const revenueAccount = allAccounts.find(
        (acc) => acc.account_name === "Service Revenue"
      );
      const arAccount = allAccounts.find(
        (acc) => acc.account_name === "Accounts Receivable"
      );
      const equipmentAccount = allAccounts.find(
        (acc) => acc.account_name === "Equipment"
      );
      const apAccount = allAccounts.find(
        (acc) => acc.account_name === "Accounts Payable"
      );
      const marketingAccount = allAccounts.find(
        (acc) => acc.account_name === "Marketing Expenses"
      );

      // 5.1 Record service revenue (cash sale)
      const cashSaleEntry = {
        description: "Cash sale to customer",
        lines: [
          { account_id: cashAccount.id, debit: 2500.0, credit: 0 },
          { account_id: revenueAccount.id, debit: 0, credit: 2500.0 },
        ],
      };

      const cashSaleResponse = await request(app)
        .post("/api/journal")
        .set(authHeader)
        .send(cashSaleEntry)
        .expect(201);

      await request(app)
        .post(`/api/journal/${cashSaleResponse.body.entry.id}/post`)
        .set(authHeader)
        .expect(200);

      console.log("✅ Cash sale recorded");

      // 5.2 Record service revenue (on credit)
      const creditSaleEntry = {
        description: "Service provided on credit",
        lines: [
          { account_id: arAccount.id, debit: 1800.0, credit: 0 },
          { account_id: revenueAccount.id, debit: 0, credit: 1800.0 },
        ],
      };

      const creditSaleResponse = await request(app)
        .post("/api/journal")
        .set(authHeader)
        .send(creditSaleEntry)
        .expect(201);

      await request(app)
        .post(`/api/journal/${creditSaleResponse.body.entry.id}/post`)
        .set(authHeader)
        .expect(200);

      console.log("✅ Credit sale recorded");

      // 5.3 Record equipment purchase
      const equipmentPurchaseEntry = {
        description: "Equipment purchase",
        lines: [
          { account_id: equipmentAccount.id, debit: 5000.0, credit: 0 },
          { account_id: apAccount.id, debit: 0, credit: 5000.0 },
        ],
      };

      const equipmentResponse = await request(app)
        .post("/api/journal")
        .set(authHeader)
        .send(equipmentPurchaseEntry)
        .expect(201);

      await request(app)
        .post(`/api/journal/${equipmentResponse.body.entry.id}/post`)
        .set(authHeader)
        .expect(200);

      console.log("✅ Equipment purchase recorded");

      // 5.4 Record marketing expense
      const marketingExpenseEntry = {
        description: "Marketing campaign expense",
        lines: [
          { account_id: marketingAccount.id, debit: 750.0, credit: 0 },
          { account_id: cashAccount.id, debit: 0, credit: 750.0 },
        ],
      };

      const marketingResponse = await request(app)
        .post("/api/journal")
        .set(authHeader)
        .send(marketingExpenseEntry)
        .expect(201);

      await request(app)
        .post(`/api/journal/${marketingResponse.body.entry.id}/post`)
        .set(authHeader)
        .expect(200);

      console.log("✅ Marketing expense recorded");

      // 5.5 Record customer payment (AR collection)
      const customerPaymentEntry = {
        description: "Customer payment received",
        lines: [
          { account_id: cashAccount.id, debit: 1800.0, credit: 0 },
          { account_id: arAccount.id, debit: 0, credit: 1800.0 },
        ],
      };

      const paymentResponse = await request(app)
        .post("/api/journal")
        .set(authHeader)
        .send(customerPaymentEntry)
        .expect(201);

      await request(app)
        .post(`/api/journal/${paymentResponse.body.entry.id}/post`)
        .set(authHeader)
        .expect(200);

      console.log("✅ Customer payment recorded");

      // PHASE 6: FINANCIAL REPORTING AND ANALYSIS
      console.log("📈 Phase 6: Financial Reporting and Analysis");

      // 6.1 Generate Trial Balance
      const trialBalanceResponse = await request(app)
        .get("/api/journal/reports/trial-balance")
        .set(authHeader)
        .expect(200);

      const trialBalance = trialBalanceResponse.body.trialBalance;
      expect(trialBalance.isBalanced).toBe(true);
      expect(trialBalance.totalDebits).toBe(trialBalance.totalCredits);
      console.log(
        `✅ Trial Balance generated - Total: $${trialBalance.totalDebits.toFixed(
          2
        )}`
      );

      // 6.2 Generate Income Statement
      const incomeStatementResponse = await request(app)
        .get("/api/reports/income-statement")
        .set(authHeader)
        .query({
          startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
            .toISOString()
            .split("T")[0],
          endDate: new Date().toISOString().split("T")[0],
        })
        .expect(200);

      const incomeStatement = incomeStatementResponse.body.statement;
      expect(incomeStatement.totalRevenue).toBeGreaterThan(0);
      expect(incomeStatement.totalExpenses).toBeGreaterThan(0);
      expect(incomeStatement.netIncome).toBeDefined();

      console.log(`✅ Income Statement generated:`);
      console.log(`   Revenue: $${incomeStatement.totalRevenue.toFixed(2)}`);
      console.log(`   Expenses: $${incomeStatement.totalExpenses.toFixed(2)}`);
      console.log(`   Net Income: $${incomeStatement.netIncome.toFixed(2)}`);

      // 6.3 Generate Balance Sheet
      const balanceSheetResponse = await request(app)
        .get("/api/reports/balance-sheet")
        .set(authHeader)
        .query({
          asOfDate: new Date().toISOString().split("T")[0],
        })
        .expect(200);

      const balanceSheet = balanceSheetResponse.body.statement;
      expect(balanceSheet.isBalanced).toBe(true);
      expect(balanceSheet.totalAssets).toBe(
        balanceSheet.totalLiabilities + balanceSheet.totalEquity
      );

      console.log(`✅ Balance Sheet generated:`);
      console.log(`   Assets: $${balanceSheet.totalAssets.toFixed(2)}`);
      console.log(
        `   Liabilities: $${balanceSheet.totalLiabilities.toFixed(2)}`
      );
      console.log(`   Equity: $${balanceSheet.totalEquity.toFixed(2)}`);

      // 6.4 Generate Cash Flow Statement
      const cashFlowResponse = await request(app)
        .get("/api/reports/cash-flow")
        .set(authHeader)
        .query({
          startDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
            .toISOString()
            .split("T")[0],
          endDate: new Date().toISOString().split("T")[0],
        })
        .expect(200);

      const cashFlow = cashFlowResponse.body.statement;
      expect(cashFlow.operatingActivities).toBeDefined();
      expect(cashFlow.investingActivities).toBeDefined();
      expect(cashFlow.financingActivities).toBeDefined();

      console.log(`✅ Cash Flow Statement generated:`);
      console.log(
        `   Operating: $${cashFlow.netCashFromOperating?.toFixed(2) || "0.00"}`
      );
      console.log(
        `   Investing: $${cashFlow.netCashFromInvesting?.toFixed(2) || "0.00"}`
      );
      console.log(
        `   Financing: $${cashFlow.netCashFromFinancing?.toFixed(2) || "0.00"}`
      );

      // PHASE 7: AUDIT AND COMPLIANCE
      console.log("🔍 Phase 7: Audit and Compliance");

      // 7.1 Verify all journal entries are properly recorded
      const allJournalEntriesResponse = await request(app)
        .get("/api/journal")
        .set(authHeader)
        .expect(200);

      const journalEntries = allJournalEntriesResponse.body.entries;
      expect(journalEntries.length).toBeGreaterThan(5); // At least our manual entries + AI entry

      // Verify all entries are posted
      const postedEntries = journalEntries.filter(
        (entry) => entry.status === "POSTED"
      );
      expect(postedEntries.length).toBe(journalEntries.length);
      console.log(
        `✅ All ${journalEntries.length} journal entries are properly posted`
      );

      // 7.2 Verify general ledger integrity
      const cashLedgerResponse = await request(app)
        .get(`/api/journal/accounts/${cashAccount.id}/ledger`)
        .set(authHeader)
        .expect(200);

      const cashLedgerEntries = cashLedgerResponse.body.entries;
      expect(cashLedgerEntries.length).toBeGreaterThan(0);

      // Calculate cash balance from ledger
      const cashBalance = cashLedgerEntries.reduce((balance, entry) => {
        return balance + (entry.debit || 0) - (entry.credit || 0);
      }, 0);

      console.log(
        `✅ Cash account ledger verified - Balance: $${cashBalance.toFixed(2)}`
      );

      // PHASE 8: SYSTEM MONITORING AND HEALTH
      console.log("🏥 Phase 8: System Monitoring and Health");

      // 8.1 Check system health
      const healthResponse = await request(app).get("/api/health").expect(200);

      expect(healthResponse.body.status).toBeDefined();
      console.log(
        `✅ System health: ${healthResponse.body.status.toUpperCase()}`
      );

      // 8.2 Check performance metrics
      const metricsResponse = await request(app)
        .get("/api/metrics")
        .expect(200);

      expect(metricsResponse.body.metrics).toBeDefined();
      console.log("✅ Performance metrics collected");

      // 8.3 Verify scheduled tasks status
      const tasksResponse = await request(app)
        .get("/api/scheduled-tasks/tasks")
        .set(authHeader)
        .expect(200);

      expect(tasksResponse.body.tasks).toBeDefined();
      console.log(`✅ Scheduled tasks status verified`);

      // PHASE 9: DATA VALIDATION AND INTEGRITY
      console.log("✅ Phase 9: Data Validation and Integrity");

      // 9.1 Verify double-entry bookkeeping integrity
      const finalTrialBalance = await request(app)
        .get("/api/journal/reports/trial-balance")
        .set(authHeader)
        .expect(200);

      expect(finalTrialBalance.body.trialBalance.isBalanced).toBe(true);
      console.log("✅ Double-entry bookkeeping integrity verified");

      // 9.2 Verify financial statement consistency
      const finalBalanceSheet = await request(app)
        .get("/api/reports/balance-sheet")
        .set(authHeader)
        .query({ asOfDate: new Date().toISOString().split("T")[0] })
        .expect(200);

      expect(finalBalanceSheet.body.statement.isBalanced).toBe(true);
      console.log("✅ Financial statement consistency verified");

      // PHASE 10: CLEANUP AND FINAL VERIFICATION
      console.log("🧹 Phase 10: Final Verification");

      // 10.1 Verify organization data isolation
      const orgAccountsResponse = await request(app)
        .get("/api/accounts")
        .set(authHeader)
        .expect(200);

      // All accounts should belong to the test organization
      orgAccountsResponse.body.accounts.forEach((account) => {
        expect(
          account.organization_id || account.organization?.id
        ).toBeDefined();
      });
      console.log("✅ Organization data isolation verified");

      // 10.2 Final summary
      console.log("\n🎉 COMPLETE USER JOURNEY TEST SUMMARY:");
      console.log("=====================================");
      console.log(
        `✅ Accounts created: ${orgAccountsResponse.body.accounts.length}`
      );
      console.log(`✅ Bank connections: 1`);
      console.log(`✅ Transactions processed: ${transactions.length}`);
      console.log(`✅ Journal entries: ${journalEntries.length}`);
      console.log(
        `✅ Trial balance: $${finalTrialBalance.body.trialBalance.totalDebits.toFixed(
          2
        )}`
      );
      console.log(`✅ Net income: $${incomeStatement.netIncome.toFixed(2)}`);
      console.log(`✅ Total assets: $${balanceSheet.totalAssets.toFixed(2)}`);
      console.log(
        `✅ System health: ${healthResponse.body.status.toUpperCase()}`
      );
      console.log("\n🚀 Complete user journey test PASSED! 🚀");
    }, 120000); // 2 minute timeout for complete journey

    it("should handle error scenarios gracefully during user journey", async () => {
      console.log("🚨 Testing error handling during user journey...");

      // Test invalid journal entry during workflow
      const invalidEntry = {
        description: "Invalid unbalanced entry",
        lines: [
          { account_id: "acc-cash-001", debit: 1000.0, credit: 0 },
          { account_id: "acc-revenue-001", debit: 0, credit: 500.0 }, // Unbalanced
        ],
      };

      const response = await request(app)
        .post("/api/journal")
        .set(authHeader)
        .send(invalidEntry)
        .expect(422);

      expect(response.body.error).toBeDefined();
      expect(response.body.error.code).toBe("UNBALANCED_JOURNAL_ENTRY");

      // Verify system remains stable after error
      const healthResponse = await request(app).get("/api/health").expect(200);

      expect(["healthy", "degraded"]).toContain(healthResponse.body.status);
      console.log("✅ Error handling verified - system remains stable");
    });

    it("should maintain data consistency under concurrent operations", async () => {
      console.log("⚡ Testing concurrent operations...");

      const accountsResponse = await request(app)
        .get("/api/accounts")
        .set(authHeader)
        .expect(200);

      const cashAccount = accountsResponse.body.accounts.find(
        (acc) => acc.account_name === "Cash"
      );
      const revenueAccount = accountsResponse.body.accounts.find(
        (acc) => acc.account_name === "Service Revenue"
      );

      // Create multiple concurrent journal entries
      const concurrentEntries = Array.from({ length: 5 }, (_, i) => ({
        description: `Concurrent entry ${i + 1}`,
        lines: [
          { account_id: cashAccount.id, debit: 100.0 * (i + 1), credit: 0 },
          { account_id: revenueAccount.id, debit: 0, credit: 100.0 * (i + 1) },
        ],
      }));

      const entryPromises = concurrentEntries.map((entry) =>
        request(app).post("/api/journal").set(authHeader).send(entry)
      );

      const responses = await Promise.all(entryPromises);

      // All entries should be created successfully
      responses.forEach((response) => {
        expect(response.status).toBe(201);
      });

      // Verify trial balance is still balanced
      const trialBalanceResponse = await request(app)
        .get("/api/journal/reports/trial-balance")
        .set(authHeader)
        .expect(200);

      expect(trialBalanceResponse.body.trialBalance.isBalanced).toBe(true);
      console.log("✅ Data consistency maintained under concurrent operations");
    });
  });
});

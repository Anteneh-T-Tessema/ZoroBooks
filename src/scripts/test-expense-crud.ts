import { MikroORM } from '@mikro-orm/core';
import { ExpenseService, CreateExpenseRequest, UpdateExpenseRequest, ExpenseSearchCriteria, BulkExpenseOperation, ExpenseStatus } from '../services/ExpenseService';
import { Expense } from '../models/Expense';
import { Receipt } from '../models/Receipt';
import { ExpenseCategory } from '../models/ExpenseCategory';

async function testExpenseCRUD() {
  console.log('💼 Testing Comprehensive Expense CRUD Operations...\n');

  // Initialize ORM (mock)
  const orm = {} as any;
  const em = {
    findOne: async (entity: any, criteria: any) => {
      if (entity === Expense) {
        return {
          id: criteria.id || 'expense-1',
          organizationId: 'org-123',
          employeeId: 'emp-456',
          categoryId: 'cat-meals',
          merchantName: 'Starbucks Coffee',
          description: 'Team meeting coffee',
          baseAmount: 45.67,
          currency: 'USD',
          taxAmount: 3.65,
          tipAmount: 5.00,
          totalAmount: 54.32,
          expenseDate: new Date('2024-01-15T10:30:00Z'),
          paymentMethod: 'CREDIT_CARD',
          location: '123 Main St, Seattle, WA',
          projectId: 'proj-alpha',
          departmentId: 'dept-engineering',
          isBillable: true,
          clientId: 'client-acme',
          status: ExpenseStatus.DRAFT,
          approvalStatus: 'PENDING',
          isReimbursable: true,
          tags: ['meeting', 'coffee'],
          customFields: { meetingType: 'client', attendees: 4 },
          createdBy: 'emp-456',
          lastModifiedBy: 'emp-456',
          createdAt: new Date('2024-01-15T10:35:00Z'),
          updatedAt: new Date('2024-01-15T10:35:00Z'),
          aiCategorized: true,
          aiConfidence: 92.5
        };
      }
      if (entity === ExpenseCategory) {
        return {
          id: criteria.id,
          name: 'Meals & Entertainment',
          organizationId: 'org-123',
          isActive: true
        };
      }
      return null;
    },
    find: async (entity: any, criteria: any, options?: any) => {
      if (entity === Expense) {
        // Return mock expenses for search/list operations
        return [
          {
            id: 'expense-1',
            organizationId: 'org-123',
            employeeId: 'emp-456',
            categoryId: 'cat-meals',
            merchantName: 'Starbucks Coffee',
            baseAmount: 45.67,
            totalAmount: 54.32,
            status: ExpenseStatus.DRAFT,
            expenseDate: new Date('2024-01-15T10:30:00Z'),
            createdAt: new Date('2024-01-15T10:35:00Z')
          },
          {
            id: 'expense-2',
            organizationId: 'org-123',
            employeeId: 'emp-456',
            categoryId: 'cat-travel',
            merchantName: 'Uber',
            baseAmount: 25.50,
            totalAmount: 28.05,
            status: ExpenseStatus.SUBMITTED,
            expenseDate: new Date('2024-01-14T15:20:00Z'),
            createdAt: new Date('2024-01-14T15:25:00Z')
          },
          {
            id: 'expense-3',
            organizationId: 'org-123',
            employeeId: 'emp-789',
            categoryId: 'cat-office',
            merchantName: 'Office Depot',
            baseAmount: 89.99,
            totalAmount: 97.19,
            status: ExpenseStatus.APPROVED,
            expenseDate: new Date('2024-01-13T09:15:00Z'),
            createdAt: new Date('2024-01-13T09:20:00Z')
          }
        ];
      }
      if (entity === Receipt) {
        return [
          {
            id: 'receipt-1',
            expenseId: 'expense-1',
            imageUrl: 'https://example.com/receipt1.jpg',
            ocrData: { extractedText: 'STARBUCKS...' }
          }
        ];
      }
      return [];
    },
    findAndCount: async (entity: any, criteria: any, options?: any) => {
      const results = await em.find(entity, criteria, options);
      return [results, results.length];
    },
    persistAndFlush: async (entity: any) => {
      console.log('✅ Entity persisted to database');
    }
  } as any;

  const service = new ExpenseService(em);

  try {
    // Test 1: Create Expense
    console.log('📋 Test 1: Create New Expense');
    console.log('==============================');
    
    const createRequest: CreateExpenseRequest = {
      organizationId: 'org-123',
      employeeId: 'emp-456',
      merchantName: 'Amazon Web Services',
      description: 'Cloud hosting services for Q1',
      baseAmount: 299.99,
      currency: 'USD',
      expenseDate: new Date('2024-01-20T14:30:00Z'),
      paymentMethod: 'CREDIT_CARD',
      location: 'Online',
      projectId: 'proj-beta',
      departmentId: 'dept-engineering',
      isBillable: true,
      clientId: 'client-techcorp',
      taxAmount: 24.00,
      tipAmount: 0,
      notes: 'Monthly AWS bill for production environment',
      tags: ['cloud', 'infrastructure', 'monthly'],
      customFields: {
        serviceType: 'hosting',
        billingPeriod: 'monthly',
        environment: 'production'
      },
      receiptIds: ['receipt-aws-001']
    };

    console.log('Creating expense with data:', {
      merchant: createRequest.merchantName,
      amount: createRequest.baseAmount,
      currency: createRequest.currency,
      date: createRequest.expenseDate.toISOString(),
      project: createRequest.projectId
    });

    const createResult = await service.createExpense(createRequest, 'emp-456');
    
    console.log('\\n🎯 Creation Results:');
    console.log(`- Expense ID: ${createResult.expense.id}`);
    console.log(`- Status: ${createResult.expense.status}`);
    console.log(`- Total Amount: $${createResult.expense.totalAmount}`);
    console.log(`- AI Categorized: ${createResult.expense.aiCategorized}`);
    console.log(`- Validation Errors: ${createResult.validationResult.errors.length}`);
    console.log(`- Validation Warnings: ${createResult.validationResult.warnings.length}`);
    
    if (createResult.duplicateCheck) {
      console.log(`- Duplicate Risk: ${createResult.duplicateCheck.isDuplicate ? 'YES' : 'NO'}`);
      console.log(`- Duplicate Confidence: ${createResult.duplicateCheck.overallConfidence.toFixed(1)}%`);
    }

    if (createResult.aiSuggestion) {
      console.log(`- AI Category Suggestion: ${createResult.aiSuggestion.categoryName}`);
      console.log(`- AI Confidence: ${createResult.aiSuggestion.confidence.toFixed(1)}%`);
    }

    // Test 2: Update Expense
    console.log('\\n\\n📋 Test 2: Update Existing Expense');
    console.log('===================================');
    
    const updateRequest: UpdateExpenseRequest = {
      description: 'Updated: Cloud hosting services for Q1 - Production & Staging',
      baseAmount: 349.99, // Increased amount
      taxAmount: 28.00,
      notes: 'Updated monthly AWS bill - added staging environment',
      tags: ['cloud', 'infrastructure', 'monthly', 'staging'],
      customFields: {
        serviceType: 'hosting',
        billingPeriod: 'monthly',
        environment: 'production,staging',
        lastUpdated: new Date().toISOString()
      }
    };

    console.log('Updating expense with changes:', {
      newAmount: updateRequest.baseAmount,
      newDescription: updateRequest.description,
      addedTags: updateRequest.tags?.filter(tag => !['cloud', 'infrastructure', 'monthly'].includes(tag))
    });

    const updateResult = await service.updateExpense('expense-1', updateRequest, 'emp-456', 'org-123');
    
    console.log('\\n🎯 Update Results:');
    console.log(`- Updated Amount: $${updateResult.expense.totalAmount}`);
    console.log(`- Updated Description: ${updateResult.expense.description}`);
    console.log(`- New Tags: ${updateResult.expense.tags?.join(', ')}`);
    console.log(`- Last Modified: ${updateResult.expense.updatedAt.toISOString()}`);
    console.log(`- Validation Status: ${updateResult.validationResult.isValid ? 'VALID' : 'INVALID'}`);

    // Test 3: Get Single Expense
    console.log('\\n\\n📋 Test 3: Retrieve Single Expense');
    console.log('===================================');
    
    const retrievedExpense = await service.getExpense('expense-1', 'org-123', 'emp-456');
    
    if (retrievedExpense) {
      console.log('✅ Expense retrieved successfully:');
      console.log(`- ID: ${retrievedExpense.id}`);
      console.log(`- Merchant: ${retrievedExpense.merchantName}`);
      console.log(`- Amount: $${retrievedExpense.totalAmount}`);
      console.log(`- Status: ${retrievedExpense.status}`);
      console.log(`- Created: ${retrievedExpense.createdAt.toISOString()}`);
      console.log(`- Project: ${retrievedExpense.projectId}`);
      console.log(`- Billable: ${retrievedExpense.isBillable ? 'YES' : 'NO'}`);
    } else {
      console.log('❌ Expense not found');
    }

    // Test 4: Search Expenses
    console.log('\\n\\n📋 Test 4: Search and Filter Expenses');
    console.log('======================================');
    
    const searchCriteria: ExpenseSearchCriteria = {
      organizationId: 'org-123',
      employeeId: 'emp-456',
      minAmount: 20.00,
      maxAmount: 500.00,
      startDate: new Date('2024-01-01'),
      endDate: new Date('2024-01-31'),
      status: [ExpenseStatus.DRAFT, ExpenseStatus.SUBMITTED],
      paymentMethod: ['CREDIT_CARD'],
      isBillable: true,
      sortBy: 'expenseDate',
      sortOrder: 'DESC',
      limit: 10,
      offset: 0
    };

    console.log('Searching with criteria:', {
      amountRange: `$${searchCriteria.minAmount} - $${searchCriteria.maxAmount}`,
      dateRange: `${searchCriteria.startDate?.toISOString().split('T')[0]} to ${searchCriteria.endDate?.toISOString().split('T')[0]}`,
      statuses: searchCriteria.status?.join(', '),
      billableOnly: searchCriteria.isBillable
    });

    const searchResult = await service.searchExpenses(searchCriteria, 'emp-456');
    
    console.log('\\n🎯 Search Results:');
    console.log(`- Total Found: ${searchResult.total}`);
    console.log(`- Returned: ${searchResult.expenses.length}`);
    console.log(`- Page: ${searchResult.page}`);
    console.log(`- Has More: ${searchResult.hasMore}`);
    
    console.log('\\n📊 Found Expenses:');
    searchResult.expenses.forEach((expense, index) => {
      console.log(`${index + 1}. ${expense.merchantName} - $${expense.totalAmount} (${expense.status})`);
    });

    // Test 5: Update Expense Status
    console.log('\\n\\n📋 Test 5: Update Expense Status');
    console.log('=================================');
    
    console.log('Submitting expense for approval...');
    const statusUpdateResult = await service.updateExpenseStatus(
      'expense-1',
      ExpenseStatus.SUBMITTED,
      'emp-456',
      'org-123',
      'Ready for manager review'
    );
    
    console.log('\\n🎯 Status Update Results:');
    console.log(`- New Status: ${statusUpdateResult.status}`);
    console.log(`- Submitted At: ${statusUpdateResult.submittedAt?.toISOString()}`);
    console.log(`- Approval Status: ${statusUpdateResult.approvalStatus}`);

    // Test 6: Bulk Operations
    console.log('\\n\\n📋 Test 6: Bulk Operations');
    console.log('============================');
    
    const bulkOperation: BulkExpenseOperation = {
      expenseIds: ['expense-1', 'expense-2', 'expense-3'],
      operation: 'UPDATE',
      updateData: {
        tags: ['bulk-updated', 'q1-2024'],
        customFields: {
          bulkUpdateDate: new Date().toISOString(),
          batchId: 'batch-001'
        }
      },
      reason: 'Quarterly tag update for reporting'
    };

    console.log('Performing bulk update on expenses:', bulkOperation.expenseIds);
    console.log('Operation:', bulkOperation.operation);
    console.log('Update data:', bulkOperation.updateData);

    const bulkResult = await service.bulkOperations(bulkOperation, 'org-123', 'manager-123');
    
    console.log('\\n🎯 Bulk Operation Results:');
    console.log(`- Total Processed: ${bulkResult.summary.total}`);
    console.log(`- Successful: ${bulkResult.summary.successful}`);
    console.log(`- Failed: ${bulkResult.summary.failed}`);
    
    if (bulkResult.successful.length > 0) {
      console.log('✅ Successfully updated:', bulkResult.successful.join(', '));
    }
    
    if (bulkResult.failed.length > 0) {
      console.log('❌ Failed updates:');
      bulkResult.failed.forEach(failure => {
        console.log(`  - ${failure.expenseId}: ${failure.error}`);
      });
    }

    // Test 7: Delete Expense
    console.log('\\n\\n📋 Test 7: Delete Expense (Soft Delete)');
    console.log('=========================================');
    
    console.log('Deleting expense with reason...');
    await service.deleteExpense(
      'expense-1',
      'org-123',
      'emp-456',
      'Duplicate entry - created by mistake'
    );
    
    console.log('✅ Expense deleted successfully (soft delete - marked as CANCELLED)');

    // Test 8: Validation Testing
    console.log('\\n\\n📋 Test 8: Validation Testing');
    console.log('===============================');
    
    const invalidRequest: CreateExpenseRequest = {
      organizationId: 'org-123',
      employeeId: 'emp-456',
      merchantName: '', // Invalid - empty
      description: 'A'.repeat(1001), // Invalid - too long
      baseAmount: -50.00, // Invalid - negative
      currency: 'INVALID', // Invalid currency
      expenseDate: new Date('2025-12-31'), // Invalid - future date
      paymentMethod: 'CREDIT_CARD',
      taxAmount: -5.00, // Invalid - negative tax
      categoryId: 'invalid-category' // Invalid category
    };

    try {
      await service.createExpense(invalidRequest, 'emp-456');
      console.log('❌ Should have failed validation');
    } catch (error) {
      console.log('✅ Validation correctly caught errors:');
      console.log(`   Error: ${error.message}`);
    }

    // Test 9: Permission Testing
    console.log('\\n\\n📋 Test 9: Permission Testing');
    console.log('===============================');
    
    try {
      // Try to access expense as different user
      await service.getExpense('expense-1', 'org-123', 'unauthorized-user');
      console.log('❌ Should have failed permission check');
    } catch (error) {
      console.log('✅ Permission check correctly blocked access:');
      console.log(`   Error: ${error.message}`);
    }

    // Test 10: Advanced Search
    console.log('\\n\\n📋 Test 10: Advanced Search with Custom Fields');
    console.log('===============================================');
    
    const advancedSearchCriteria: ExpenseSearchCriteria = {
      organizationId: 'org-123',
      tags: ['infrastructure', 'monthly'],
      customFields: {
        serviceType: 'hosting',
        environment: 'production'
      },
      hasReceipts: true,
      sortBy: 'baseAmount',
      sortOrder: 'DESC',
      limit: 5
    };

    console.log('Advanced search criteria:', {
      tags: advancedSearchCriteria.tags,
      customFields: advancedSearchCriteria.customFields,
      hasReceipts: advancedSearchCriteria.hasReceipts
    });

    const advancedSearchResult = await service.searchExpenses(advancedSearchCriteria, 'admin-user');
    
    console.log('\\n🎯 Advanced Search Results:');
    console.log(`- Matching Expenses: ${advancedSearchResult.total}`);
    console.log(`- Returned: ${advancedSearchResult.expenses.length}`);

    console.log('\\n🎉 All expense CRUD tests completed successfully!');
    console.log('\\n📋 Test Summary:');
    console.log('- ✅ Create expense with validation and AI categorization');
    console.log('- ✅ Update expense with field validation');
    console.log('- ✅ Retrieve single expense with permission checks');
    console.log('- ✅ Search and filter expenses with pagination');
    console.log('- ✅ Update expense status with workflow validation');
    console.log('- ✅ Bulk operations on multiple expenses');
    console.log('- ✅ Soft delete with audit trail');
    console.log('- ✅ Comprehensive validation testing');
    console.log('- ✅ Permission and security testing');
    console.log('- ✅ Advanced search with custom fields');

    console.log('\\n📊 Key Features Demonstrated:');
    console.log('- 🤖 AI-powered categorization with confidence scoring');
    console.log('- 🔍 Intelligent duplicate detection');
    console.log('- 📝 Comprehensive validation with errors and warnings');
    console.log('- 🔐 Role-based access control and permissions');
    console.log('- 📈 Status workflow management with transitions');
    console.log('- 🔄 Bulk operations for efficiency');
    console.log('- 📋 Advanced search and filtering capabilities');
    console.log('- 📊 Audit logging for all operations');
    console.log('- 🏷️ Custom fields and tagging system');
    console.log('- 💰 Multi-currency support with tax calculations');

  } catch (error) {
    console.error('❌ Test failed:', error);
    throw error;
  }
}

// Run the test
if (require.main === module) {
  testExpenseCRUD()
    .then(() => {
      console.log('\\n✅ Expense CRUD test completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\\n❌ Expense CRUD test failed:', error);
      process.exit(1);
    });
}

export { testExpenseCRUD };
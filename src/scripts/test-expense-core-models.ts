import { MikroORM } from '@mikro-orm/core';
import config from '../mikro-orm.config';
import { ExpenseTrackingService } from '../services/ExpenseTrackingService';

async function testExpenseCoreModels() {
  console.log('🧪 Testing Expense Management Core Models...');
  
  const orm = await MikroORM.init(config);
  const em = orm.em.fork();

  try {
    // Get or create test organization
    let organization = await em.findOne('Organization', {});
    if (!organization) {
      organization = em.create('Organization', {
        id: generateId(),
        name: 'Test Organization',
        email: 'test@example.com',
        baseCurrency: 'USD',
        timezone: 'America/New_York',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(organization);
      console.log('✅ Test organization created');
    }

    // Get or create test user
    let user = await em.findOne('User', { organizationId: organization.id });
    if (!user) {
      user = em.create('User', {
        id: generateId(),
        organizationId: organization.id,
        email: 'test.user@example.com',
        name: 'Test User',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(user);
      console.log('✅ Test user created');
    }

    // Test ExpenseTrackingService
    const expenseService = new ExpenseTrackingService(em);

    // Test 1: Create expense category
    console.log('📝 Testing expense category creation...');
    const category = await expenseService.createCategory({
      organizationId: organization.id,
      name: 'Test Travel',
      description: 'Test travel expenses',
      allowSubcategories: true,
      requiresReceipt: true,
      maxAmount: 1000,
      taxDeductible: true,
      glAccountCode: '6100',
      isActive: true
    }, user.id);
    console.log(`✅ Category created: ${category.name} (${category.id})`);

    // Test 2: Create subcategory
    console.log('📝 Testing subcategory creation...');
    const subcategory = await expenseService.createCategory({
      organizationId: organization.id,
      name: 'Test Airfare',
      description: 'Test airline tickets',
      parentCategoryId: category.id,
      allowSubcategories: false,
      requiresReceipt: true,
      maxAmount: 2000,
      taxDeductible: true,
      glAccountCode: '6101',
      isActive: true
    }, user.id);
    console.log(`✅ Subcategory created: ${subcategory.name} (${subcategory.id})`);

    // Test 3: Get category hierarchy
    console.log('📝 Testing category hierarchy...');
    const hierarchy = await expenseService.getCategoryHierarchy(organization.id);
    console.log(`✅ Category hierarchy retrieved: ${hierarchy.length} root categories`);

    // Test 4: Create expense
    console.log('📝 Testing expense creation...');
    const expense = await expenseService.createExpense({
      organizationId: organization.id,
      employeeId: user.id,
      categoryId: subcategory.id,
      amount: 450.00,
      currency: 'USD',
      description: 'Flight to conference',
      businessPurpose: 'Attend industry conference',
      expenseDate: new Date(),
      merchantName: 'Test Airlines',
      paymentMethod: 'CREDIT_CARD',
      cardLast4: '1234',
      isPersonal: false,
      isBillable: true,
      tags: ['conference', 'travel'],
      customFields: { conferenceId: 'CONF2024' },
      receiptIds: [],
      attachmentIds: []
    }, user.id);
    console.log(`✅ Expense created: ${expense.description} - $${expense.amount} (${expense.id})`);

    // Test 5: Update expense
    console.log('📝 Testing expense update...');
    const updatedExpense = await expenseService.updateExpense(
      expense.id,
      organization.id,
      {
        amount: 475.00,
        description: 'Flight to conference - updated',
        merchantName: 'Test Airlines Inc'
      },
      user.id
    );
    console.log(`✅ Expense updated: ${updatedExpense.description} - $${updatedExpense.amount}`);

    // Test 6: Get expenses with filters
    console.log('📝 Testing expense retrieval with filters...');
    const expensesResult = await expenseService.getExpenses({
      organizationId: organization.id,
      employeeId: user.id,
      categoryId: subcategory.id,
      minAmount: 400,
      maxAmount: 500
    }, { page: 1, limit: 10 });
    console.log(`✅ Expenses retrieved: ${expensesResult.expenses.length} expenses found`);

    // Test 7: Submit expense
    console.log('📝 Testing expense submission...');
    const submittedExpense = await expenseService.submitExpense(
      expense.id,
      organization.id,
      user.id
    );
    console.log(`✅ Expense submitted: Status = ${submittedExpense.status}`);

    // Test 8: Get expense summary
    console.log('📝 Testing expense summary...');
    const summary = await expenseService.getExpenseSummary(organization.id);
    console.log(`✅ Expense summary: ${summary.totalExpenses} expenses, $${summary.totalAmount} total`);

    // Test 9: Test policy violations
    console.log('📝 Testing policy violation detection...');
    const highAmountExpense = await expenseService.createExpense({
      organizationId: organization.id,
      employeeId: user.id,
      categoryId: subcategory.id,
      amount: 2500.00, // Exceeds category limit
      currency: 'USD',
      description: 'Expensive flight',
      businessPurpose: 'Emergency travel',
      expenseDate: new Date(),
      merchantName: 'Premium Airlines',
      paymentMethod: 'CREDIT_CARD',
      isPersonal: false,
      isBillable: false,
      tags: ['emergency'],
      customFields: {},
      receiptIds: [], // Missing receipt for high amount
      attachmentIds: []
    }, user.id);
    console.log(`✅ High amount expense created with ${highAmountExpense.policyViolations.length} policy violations`);

    // Test 10: Test duplicate detection
    console.log('📝 Testing duplicate expense detection...');
    const duplicateExpense = await expenseService.createExpense({
      organizationId: organization.id,
      employeeId: user.id,
      categoryId: subcategory.id,
      amount: 475.00, // Same amount as first expense
      currency: 'USD',
      description: 'Another flight',
      businessPurpose: 'Another conference',
      expenseDate: new Date(), // Same date
      merchantName: 'Test Airlines Inc', // Same merchant
      paymentMethod: 'CREDIT_CARD',
      isPersonal: false,
      isBillable: true,
      tags: ['conference'],
      customFields: {},
      receiptIds: [],
      attachmentIds: []
    }, user.id);
    console.log(`✅ Potential duplicate expense created with ${duplicateExpense.policyViolations.length} violations`);

    // Display test results summary
    console.log('\n📊 Test Results Summary:');
    console.log(`   - Organization: ${organization.name}`);
    console.log(`   - Test User: ${user.name}`);
    console.log(`   - Categories Created: 2 (1 parent, 1 child)`);
    console.log(`   - Expenses Created: 3`);
    console.log(`   - Policy Violations Detected: ${highAmountExpense.policyViolations.length + duplicateExpense.policyViolations.length}`);
    console.log(`   - Total Amount: $${summary.totalAmount}`);

    console.log('\n🎉 All core model tests completed successfully!');

  } catch (error) {
    console.error('❌ Error testing expense core models:', error);
    throw error;
  } finally {
    await orm.close();
  }
}

function generateId(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

// Run the test if this file is executed directly
if (require.main === module) {
  testExpenseCoreModels()
    .then(() => {
      console.log('Tests completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Tests failed:', error);
      process.exit(1);
    });
}

export { testExpenseCoreModels };
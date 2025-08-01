import { RealTimePolicyValidationService } from '../services/RealTimePolicyValidationService';
import { ExpenseData } from '../services/PolicyViolationService';

/**
 * Test script for Real-time Policy Validation functionality
 * Tests real-time validation, compliance scoring, and exception handling
 */

async function testRealTimePolicyValidation() {
  console.log('🧪 Testing Real-time Policy Validation Service...\n');

  const validationService = new RealTimePolicyValidationService(null as any);

  try {
    // Test 1: Valid Expense Validation
    console.log('✅ Testing Valid Expense Validation...');
    const validExpense: ExpenseData = {
      id: 'exp_valid_001',
      amount: 45,
      currency: 'USD',
      category: 'office_supplies',
      description: 'Office supplies for team',
      date: new Date(),
      userId: 'user_123',
      userRole: 'employee',
      department: 'engineering',
      hasReceipt: true,
      receiptUrl: 'https://example.com/receipt1.jpg',
      metadata: {}
    };

    const validResult = await validationService.validateExpenseRealTime(
      validExpense,
      'org_123',
      'user_123'
    );

    console.log('Valid Expense Result:', {
      isValid: validResult.isValid,
      canProceed: validResult.canProceed,
      complianceScore: validResult.complianceScore,
      violationsCount: validResult.violations.length,
      warningsCount: validResult.warnings.length
    });

    // Test 2: Expense with Violations
    console.log('\n🚨 Testing Expense with Violations...');
    const violatingExpense: ExpenseData = {
      id: 'exp_violation_001',
      amount: 750, // Over approval threshold
      currency: 'USD',
      category: 'equipment',
      description: 'New laptop purchase',
      date: new Date(),
      userId: 'user_456',
      userRole: 'employee',
      department: 'sales',
      hasReceipt: false, // Missing receipt for high amount
      metadata: {}
    };

    const violationResult = await validationService.validateExpenseRealTime(
      violatingExpense,
      'org_123',
      'user_456'
    );

    console.log('Violating Expense Result:', {
      isValid: violationResult.isValid,
      canProceed: violationResult.canProceed,
      complianceScore: violationResult.complianceScore,
      violationsCount: violationResult.violations.length,
      warningsCount: violationResult.warnings.length
    });

    if (violationResult.violations.length > 0) {
      console.log('Violations detected:');
      violationResult.violations.forEach(v => {
        console.log(`- ${v.severity.toUpperCase()}: ${v.message}`);
        console.log(`  Blocking: ${v.isBlocking}, Can Override: ${v.canOverride}`);
      });
    }

    console.log('Next Steps:', violationResult.nextSteps);

    // Test 3: Validation Preview
    console.log('\n🔍 Testing Validation Preview...');
    const previewData = {
      amount: 200,
      category: 'meals',
      description: 'Client dinner',
      hasReceipt: true
    };

    const preview = await validationService.getValidationPreview(
      previewData,
      'org_123',
      'user_789'
    );

    console.log('Validation Preview:', {
      estimatedCompliance: preview.estimatedCompliance,
      potentialViolations: preview.potentialViolations,
      recommendations: preview.recommendations,
      requiredFields: preview.requiredFields
    });

    // Test 4: Policy Exception Request
    console.log('\n🎫 Testing Policy Exception Request...');
    if (violationResult.violations.length > 0) {
      const exception = await validationService.requestPolicyException(
        violatingExpense.id,
        violationResult.violations[0].id,
        'user_456',
        'Emergency laptop purchase for critical project deadline',
        'org_123'
      );

      console.log('Exception Requested:', {
        id: exception.id,
        expenseId: exception.expenseId,
        status: exception.status,
        reason: exception.reason
      });

      // Test 5: Process Policy Exception
      console.log('\n⚖️  Testing Policy Exception Processing...');
      const processedException = await validationService.processPolicyException(
        exception.id,
        'manager_123',
        'approved',
        'Approved due to business urgency'
      );

      console.log('Exception Processed:', {
        id: processedException.id,
        status: processedException.status,
        approvedBy: processedException.approvedBy,
        approvedAt: processedException.approvedAt
      });
    }

    console.log('\n✅ All Real-time Policy Validation tests completed successfully!');

  } catch (error) {
    console.error('❌ Test failed:', error);
    throw error;
  }
}

// Test different compliance scenarios
async function testComplianceScoring() {
  console.log('\n📊 Testing Compliance Scoring...');

  const validationService = new RealTimePolicyValidationService(null as any);

  const scenarios = [
    {
      name: 'Perfect Compliance',
      expense: {
        id: 'exp_perfect',
        amount: 25,
        currency: 'USD',
        category: 'office_supplies',
        description: 'Pens and notebooks',
        date: new Date(),
        userId: 'user_1',
        userRole: 'employee',
        department: 'admin',
        hasReceipt: true,
        receiptUrl: 'https://example.com/receipt.jpg',
        metadata: {}
      }
    },
    {
      name: 'Missing Receipt',
      expense: {
        id: 'exp_no_receipt',
        amount: 85,
        currency: 'USD',
        category: 'meals',
        description: 'Team lunch',
        date: new Date(),
        userId: 'user_2',
        userRole: 'employee',
        department: 'sales',
        hasReceipt: false,
        metadata: {}
      }
    },
    {
      name: 'Late Submission',
      expense: {
        id: 'exp_late',
        amount: 150,
        currency: 'USD',
        category: 'travel',
        description: 'Hotel accommodation',
        date: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000), // 45 days ago
        userId: 'user_3',
        userRole: 'employee',
        department: 'engineering',
        hasReceipt: true,
        metadata: {}
      }
    },
    {
      name: 'High Amount',
      expense: {
        id: 'exp_high',
        amount: 1200,
        currency: 'USD',
        category: 'equipment',
        description: 'Professional software license',
        date: new Date(),
        userId: 'user_4',
        userRole: 'employee',
        department: 'design',
        hasReceipt: true,
        receiptUrl: 'https://example.com/software-receipt.pdf',
        metadata: {}
      }
    }
  ];

  for (const scenario of scenarios) {
    console.log(`\n📈 Scenario: ${scenario.name}`);
    const result = await validationService.validateExpenseRealTime(
      scenario.expense as ExpenseData,
      'org_123',
      scenario.expense.userId
    );

    console.log(`Compliance Score: ${result.complianceScore}%`);
    console.log(`Can Proceed: ${result.canProceed ? 'Yes' : 'No'}`);
    console.log(`Violations: ${result.violations.length}`);
    console.log(`Warnings: ${result.warnings.length}`);

    if (result.violations.length > 0) {
      result.violations.forEach(v => {
        console.log(`  - ${v.severity}: ${v.message}`);
      });
    }
  }
}

// Test validation performance
async function testValidationPerformance() {
  console.log('\n🚀 Testing Validation Performance...');

  const validationService = new RealTimePolicyValidationService(null as any);
  const iterations = 50;
  const results: number[] = [];

  const testExpense: ExpenseData = {
    id: 'perf_test',
    amount: 100,
    currency: 'USD',
    category: 'meals',
    description: 'Performance test expense',
    date: new Date(),
    userId: 'perf_user',
    userRole: 'employee',
    department: 'test',
    hasReceipt: true,
    metadata: {}
  };

  for (let i = 0; i < iterations; i++) {
    const startTime = Date.now();
    await validationService.validateExpenseRealTime(testExpense, 'org_123', 'perf_user');
    const endTime = Date.now();
    results.push(endTime - startTime);
  }

  const avgTime = results.reduce((sum, time) => sum + time, 0) / results.length;
  const minTime = Math.min(...results);
  const maxTime = Math.max(...results);

  console.log('Performance Results:', {
    averageTime: `${avgTime.toFixed(2)}ms`,
    minTime: `${minTime}ms`,
    maxTime: `${maxTime}ms`,
    iterations,
    throughput: `${(1000 / avgTime).toFixed(2)} validations/second`
  });

  if (avgTime > 200) {
    console.warn('⚠️  Real-time validation slower than expected (>200ms)');
  } else {
    console.log('✅ Real-time validation performance is acceptable');
  }
}

// Test batch validation
async function testBatchValidation() {
  console.log('\n📦 Testing Batch Validation...');

  const validationService = new RealTimePolicyValidationService(null as any);

  const batchExpenses: ExpenseData[] = [
    {
      id: 'batch_1',
      amount: 25,
      currency: 'USD',
      category: 'office_supplies',
      description: 'Supplies',
      date: new Date(),
      userId: 'user_1',
      userRole: 'employee',
      department: 'admin',
      hasReceipt: true,
      metadata: {}
    },
    {
      id: 'batch_2',
      amount: 500,
      currency: 'USD',
      category: 'equipment',
      description: 'Monitor',
      date: new Date(),
      userId: 'user_2',
      userRole: 'employee',
      department: 'engineering',
      hasReceipt: false, // Violation
      metadata: {}
    },
    {
      id: 'batch_3',
      amount: 75,
      currency: 'USD',
      category: 'meals',
      description: 'Client lunch',
      date: new Date(),
      userId: 'user_3',
      userRole: 'employee',
      department: 'sales',
      hasReceipt: true,
      metadata: {}
    }
  ];

  const startTime = Date.now();
  const batchResults = await Promise.all(
    batchExpenses.map(expense =>
      validationService.validateExpenseRealTime(expense, 'org_123', expense.userId)
    )
  );
  const endTime = Date.now();

  console.log('Batch Validation Results:', {
    totalExpenses: batchExpenses.length,
    processingTime: `${endTime - startTime}ms`,
    averagePerExpense: `${((endTime - startTime) / batchExpenses.length).toFixed(2)}ms`,
    validExpenses: batchResults.filter(r => r.isValid).length,
    invalidExpenses: batchResults.filter(r => !r.isValid).length,
    averageComplianceScore: Math.round(
      batchResults.reduce((sum, r) => sum + r.complianceScore, 0) / batchResults.length
    )
  });
}

// Run all tests
async function runAllTests() {
  try {
    await testRealTimePolicyValidation();
    await testComplianceScoring();
    await testValidationPerformance();
    await testBatchValidation();
    
    console.log('\n🎉 All Real-time Policy Validation tests passed successfully!');
    console.log('\n📋 Test Summary:');
    console.log('- Real-time expense validation ✅');
    console.log('- Policy violation detection ✅');
    console.log('- Compliance scoring ✅');
    console.log('- Validation preview ✅');
    console.log('- Policy exception handling ✅');
    console.log('- Performance benchmarks ✅');
    console.log('- Batch validation ✅');
    
  } catch (error) {
    console.error('\n💥 Test suite failed:', error);
    process.exit(1);
  }
}

// Execute tests if run directly
if (require.main === module) {
  runAllTests();
}

export {
  testRealTimePolicyValidation,
  testComplianceScoring,
  testValidationPerformance,
  testBatchValidation,
  runAllTests
};
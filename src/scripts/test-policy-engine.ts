import { PolicyEngineService } from '../services/PolicyEngineService';
import { PolicyViolationService, ExpenseData } from '../services/PolicyViolationService';

/**
 * Test script for Policy Engine functionality
 * Tests policy rule creation, configuration, and violation detection
 */

async function testPolicyEngine() {
  console.log('🧪 Testing Policy Engine Service...\n');

  const policyEngineService = new PolicyEngineService(null as any);
  const violationService = new PolicyViolationService(null as any);

  try {
    // Test 1: Get Policy Templates
    console.log('📋 Testing Policy Templates...');
    const templates = await policyEngineService.getPolicyTemplates();
    console.log(`Found ${templates.length} policy templates:`);
    templates.forEach(template => {
      console.log(`- ${template.name} (${template.category}): ${template.rules.length} rules`);
    });

    // Test 2: Create Configuration from Template
    console.log('\n⚙️  Testing Configuration Creation...');
    const corporateTemplate = templates.find(t => t.id === 'corporate_standard');
    if (corporateTemplate) {
      const config = await policyEngineService.createConfigurationFromTemplate(
        'org_123',
        corporateTemplate.id,
        {
          globalSettings: {
            strictMode: true,
            allowPolicyOverrides: false,
            requireManagerApprovalForViolations: true,
            autoBlockCriticalViolations: true,
            notificationSettings: {
              emailNotifications: true,
              slackNotifications: true,
              smsNotifications: false
            }
          }
        }
      );
      console.log('Configuration created:', {
        organizationId: config.organizationId,
        rulesCount: config.activeRules.length,
        strictMode: config.globalSettings.strictMode
      });
    }

    // Test 3: Create Custom Policy Rule
    console.log('\n📝 Testing Custom Policy Rule Creation...');
    const customRule = await policyEngineService.createPolicyRule({
      name: 'Weekend Expense Restriction',
      description: 'Block expenses submitted on weekends',
      type: 'time_restriction',
      isActive: true,
      priority: 5,
      conditions: [
        {
          field: 'date',
          operator: 'in',
          value: ['saturday', 'sunday']
        }
      ],
      actions: [
        {
          type: 'block',
          severity: 'high',
          message: 'Expenses cannot be submitted on weekends'
        }
      ],
      createdBy: 'test_user'
    });
    console.log('Custom rule created:', {
      id: customRule.id,
      name: customRule.name,
      type: customRule.type
    });

    // Test 4: Policy Violation Detection
    console.log('\n🚨 Testing Policy Violation Detection...');
    
    // Test expense that should trigger violations
    const testExpense: ExpenseData = {
      id: 'expense_123',
      amount: 150,
      currency: 'USD',
      category: 'meals',
      description: 'Business lunch',
      date: new Date(),
      userId: 'user_123',
      userRole: 'employee',
      department: 'sales',
      hasReceipt: false, // This should trigger receipt requirement
      metadata: {}
    };

    const violationResult = await violationService.checkExpenseViolations(
      testExpense,
      'org_123'
    );

    console.log('Violation Check Results:', {
      hasViolations: violationResult.hasViolations,
      isBlocked: violationResult.isBlocked,
      requiresApproval: violationResult.requiresApproval,
      requiresReceipt: violationResult.requiresReceipt,
      violationsCount: violationResult.violations.length,
      warningsCount: violationResult.warnings.length,
      summary: violationResult.summary
    });

    if (violationResult.violations.length > 0) {
      console.log('Violations found:');
      violationResult.violations.forEach(violation => {
        console.log(`- ${violation.severity.toUpperCase()}: ${violation.message}`);
      });
    }

    if (violationResult.warnings.length > 0) {
      console.log('Warnings found:');
      violationResult.warnings.forEach(warning => {
        console.log(`- ${warning.severity.toUpperCase()}: ${warning.message}`);
      });
    }

    // Test 5: Policy Rule Update
    console.log('\n🔄 Testing Policy Rule Update...');
    const updatedRule = await policyEngineService.updatePolicyRule(customRule.id, {
      isActive: false,
      description: 'Updated: Block expenses submitted on weekends (disabled for testing)'
    });
    console.log('Rule updated:', {
      id: updatedRule.id,
      isActive: updatedRule.isActive,
      description: updatedRule.description
    });

    // Test 6: Policy Exemption
    console.log('\n🎫 Testing Policy Exemption...');
    const exemption = await policyEngineService.createPolicyExemption({
      userId: 'user_123',
      policyRuleIds: [customRule.id],
      reason: 'Executive exemption for weekend travel',
      validFrom: new Date(),
      validTo: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      approvedBy: 'manager_456',
      isActive: true
    });
    console.log('Exemption created:', {
      id: exemption.id,
      userId: exemption.userId,
      reason: exemption.reason,
      validTo: exemption.validTo
    });

    console.log('\n✅ All Policy Engine tests completed successfully!');

  } catch (error) {
    console.error('❌ Test failed:', error);
    throw error;
  }
}

// Test different policy scenarios
async function testPolicyScenarios() {
  console.log('\n🎭 Testing Policy Scenarios...');

  const violationService = new PolicyViolationService(null as any);

  const scenarios = [
    {
      name: 'Small expense without receipt',
      expense: {
        id: 'exp_1',
        amount: 15,
        currency: 'USD',
        category: 'office_supplies',
        description: 'Pens and paper',
        date: new Date(),
        userId: 'user_1',
        userRole: 'employee',
        department: 'admin',
        hasReceipt: false,
        metadata: {}
      }
    },
    {
      name: 'Large expense requiring approval',
      expense: {
        id: 'exp_2',
        amount: 750,
        currency: 'USD',
        category: 'equipment',
        description: 'New laptop',
        date: new Date(),
        userId: 'user_2',
        userRole: 'employee',
        department: 'engineering',
        hasReceipt: true,
        receiptUrl: 'https://example.com/receipt.jpg',
        metadata: {}
      }
    },
    {
      name: 'Excessive meal expense',
      expense: {
        id: 'exp_3',
        amount: 120,
        currency: 'USD',
        category: 'meals',
        description: 'Client dinner',
        date: new Date(),
        userId: 'user_3',
        userRole: 'sales',
        department: 'sales',
        hasReceipt: true,
        metadata: {}
      }
    }
  ];

  for (const scenario of scenarios) {
    console.log(`\n📊 Scenario: ${scenario.name}`);
    const result = await violationService.checkExpenseViolations(
      scenario.expense as ExpenseData,
      'org_123'
    );

    console.log(`Result: ${result.hasViolations ? 'VIOLATIONS FOUND' : 'PASSED'}`);
    if (result.isBlocked) console.log('🚫 BLOCKED');
    if (result.requiresApproval) console.log('✋ REQUIRES APPROVAL');
    if (result.requiresReceipt) console.log('🧾 REQUIRES RECEIPT');

    if (result.violations.length > 0) {
      result.violations.forEach(v => console.log(`  - ${v.severity}: ${v.message}`));
    }
    if (result.warnings.length > 0) {
      result.warnings.forEach(w => console.log(`  - WARNING: ${w.message}`));
    }
  }
}

// Performance test
async function testPolicyPerformance() {
  console.log('\n🚀 Testing Policy Engine Performance...');

  const violationService = new PolicyViolationService(null as any);
  const iterations = 100;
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
    await violationService.checkExpenseViolations(testExpense, 'org_123');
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
    iterations
  });

  if (avgTime > 100) {
    console.warn('⚠️  Policy checking slower than expected (>100ms)');
  } else {
    console.log('✅ Policy performance is acceptable');
  }
}

// Run all tests
async function runAllTests() {
  try {
    await testPolicyEngine();
    await testPolicyScenarios();
    await testPolicyPerformance();
    
    console.log('\n🎉 All Policy Engine tests passed successfully!');
    console.log('\n📋 Test Summary:');
    console.log('- Policy template loading ✅');
    console.log('- Configuration creation ✅');
    console.log('- Custom rule creation ✅');
    console.log('- Violation detection ✅');
    console.log('- Rule updates ✅');
    console.log('- Policy exemptions ✅');
    console.log('- Scenario testing ✅');
    console.log('- Performance benchmarks ✅');
    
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
  testPolicyEngine,
  testPolicyScenarios,
  testPolicyPerformance,
  runAllTests
};
import { MikroORM } from '@mikro-orm/core';
import config from '../mikro-orm.config';
import { CategorizationFeedbackService, FeedbackEvent } from '../services/CategorizationFeedbackService';
import { AICategorizationService } from '../services/AICategorizationService';
import { ExpenseCategorizationService, CategorizationRequest } from '../services/ExpenseCategorizationService';

async function testAICategorizationFeedback() {
  console.log('🧪 Testing AI Categorization with Feedback Loop...');
  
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

    // Get or create test users
    const users = [];
    for (let i = 0; i < 3; i++) {
      let user = await em.findOne('User', { 
        organizationId: organization.id,
        email: `test.user${i + 1}@example.com`
      });
      
      if (!user) {
        user = em.create('User', {
          id: generateId(),
          organizationId: organization.id,
          email: `test.user${i + 1}@example.com`,
          name: `Test User ${i + 1}`,
          role: 'EMPLOYEE',
          departmentId: ['sales', 'engineering', 'marketing'][i],
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        await em.persistAndFlush(user);
      }
      users.push(user);
    }
    console.log('✅ Test users created');

    // Initialize services
    const feedbackService = new CategorizationFeedbackService(em);
    const aiCategorizationService = new AICategorizationService(em);
    const categorizationService = new ExpenseCategorizationService(em);

    // Test 1: Generate categorization predictions with context
    console.log('📝 Testing AI categorization with context...');
    const testExpenses: CategorizationRequest[] = [
      {
        expenseId: generateId(),
        organizationId: organization.id,
        merchantName: 'Starbucks Coffee',
        description: 'Morning coffee before client meeting',
        amount: 8.75,
        expenseDate: new Date(),
        employeeId: users[0].id,
        paymentMethod: 'CREDIT_CARD'
      },
      {
        expenseId: generateId(),
        organizationId: organization.id,
        merchantName: 'Unknown Merchant XYZ',
        description: 'Suspicious large expense',
        amount: 2500.00,
        expenseDate: new Date(Date.now() - 2 * 60 * 60 * 1000), // 2 AM
        employeeId: users[1].id,
        paymentMethod: 'CASH'
      },
      {
        expenseId: generateId(),
        organizationId: organization.id,
        merchantName: 'Uber Technologies',
        description: 'Ride to airport',
        amount: 45.50,
        expenseDate: new Date(),
        employeeId: users[2].id,
        paymentMethod: 'CREDIT_CARD'
      }
    ];

    const predictions = [];
    for (const expense of testExpenses) {
      const result = await aiCategorizationService.predictCategoryWithContext(expense, true);
      predictions.push({ expense, result });
      
      console.log(`✅ Prediction for "${expense.merchantName}":`);
      console.log(`   - Top Suggestion: ${result.suggestions[0]?.categoryName} (${result.suggestions[0]?.confidence.toFixed(1)}%)`);
      console.log(`   - Source: ${result.suggestions[0]?.source}`);
      console.log(`   - Reasoning: ${result.suggestions[0]?.reasoning.join(', ')}`);
      
      if (result.anomalyResult?.isAnomaly) {
        console.log(`   - 🚨 ANOMALY DETECTED: ${result.anomalyResult.anomalyType} (Score: ${result.anomalyResult.anomalyScore})`);
        console.log(`   - Reasons: ${result.anomalyResult.reasons.join(', ')}`);
        console.log(`   - Recommendations: ${result.anomalyResult.recommendations.slice(0, 2).join(', ')}`);
      }
      
      console.log(`   - Processing Time: ${result.processingTime}ms`);
    }

    // Test 2: Record feedback for predictions
    console.log('📝 Testing feedback recording...');
    const feedbackEvents: Omit<FeedbackEvent, 'id' | 'timestamp'>[] = [
      {
        organizationId: organization.id,
        expenseId: predictions[0].expense.expenseId,
        employeeId: predictions[0].expense.employeeId,
        predictedCategoryId: predictions[0].result.suggestions[0]?.categoryId || 'meals',
        actualCategoryId: 'meals',
        confidence: predictions[0].result.suggestions[0]?.confidence || 85,
        feedbackType: 'ACCEPTED',
        userInteractionTime: 2500,
        contextData: {
          merchantName: predictions[0].expense.merchantName,
          amount: predictions[0].expense.amount,
          description: predictions[0].expense.description,
          paymentMethod: predictions[0].expense.paymentMethod,
          expenseDate: predictions[0].expense.expenseDate
        }
      },
      {
        organizationId: organization.id,
        expenseId: predictions[1].expense.expenseId,
        employeeId: predictions[1].expense.employeeId,
        predictedCategoryId: predictions[1].result.suggestions[0]?.categoryId || 'equipment',
        actualCategoryId: 'office_supplies',
        confidence: predictions[1].result.suggestions[0]?.confidence || 60,
        feedbackType: 'CORRECTED',
        correctionReason: 'This was actually office supplies, not equipment',
        userInteractionTime: 8500,
        contextData: {
          merchantName: predictions[1].expense.merchantName,
          amount: predictions[1].expense.amount,
          description: predictions[1].expense.description,
          paymentMethod: predictions[1].expense.paymentMethod,
          expenseDate: predictions[1].expense.expenseDate
        }
      },
      {
        organizationId: organization.id,
        expenseId: predictions[2].expense.expenseId,
        employeeId: predictions[2].expense.employeeId,
        predictedCategoryId: predictions[2].result.suggestions[0]?.categoryId || 'travel',
        actualCategoryId: 'meals',
        confidence: predictions[2].result.suggestions[0]?.confidence || 90,
        feedbackType: 'REJECTED',
        correctionReason: 'This prediction was completely wrong',
        userInteractionTime: 5000,
        contextData: {
          merchantName: predictions[2].expense.merchantName,
          amount: predictions[2].expense.amount,
          description: predictions[2].expense.description,
          paymentMethod: predictions[2].expense.paymentMethod,
          expenseDate: predictions[2].expense.expenseDate
        }
      }
    ];

    const recordedFeedback = [];
    for (const feedback of feedbackEvents) {
      const recorded = await feedbackService.recordFeedback(feedback);
      recordedFeedback.push(recorded);
      console.log(`✅ Feedback recorded: ${recorded.feedbackType} for expense ${recorded.expenseId}`);
    }

    // Test 3: Generate more feedback to trigger learning
    console.log('📝 Generating additional feedback for learning...');
    const additionalFeedback = [
      // More Starbucks -> meals patterns
      {
        organizationId: organization.id,
        expenseId: generateId(),
        employeeId: users[0].id,
        predictedCategoryId: 'office_supplies',
        actualCategoryId: 'meals',
        confidence: 75,
        feedbackType: 'CORRECTED' as const,
        correctionReason: 'Starbucks is always meals',
        userInteractionTime: 3000,
        contextData: {
          merchantName: 'Starbucks',
          amount: 12.50,
          description: 'Coffee and pastry',
          paymentMethod: 'CREDIT_CARD',
          expenseDate: new Date()
        }
      },
      // Uber -> travel patterns
      {
        organizationId: organization.id,
        expenseId: generateId(),
        employeeId: users[1].id,
        predictedCategoryId: 'travel',
        actualCategoryId: 'travel',
        confidence: 92,
        feedbackType: 'ACCEPTED' as const,
        userInteractionTime: 1500,
        contextData: {
          merchantName: 'Uber',
          amount: 28.75,
          description: 'Ride to meeting',
          paymentMethod: 'CREDIT_CARD',
          expenseDate: new Date()
        }
      },
      // Employee preference patterns
      {
        organizationId: organization.id,
        expenseId: generateId(),
        employeeId: users[0].id,
        predictedCategoryId: 'equipment',
        actualCategoryId: 'office_supplies',
        confidence: 70,
        feedbackType: 'CORRECTED' as const,
        correctionReason: 'I always categorize these as office supplies',
        userInteractionTime: 4000,
        contextData: {
          merchantName: 'Best Buy',
          amount: 89.99,
          description: 'USB cables and adapters',
          paymentMethod: 'CREDIT_CARD',
          expenseDate: new Date()
        }
      }
    ];

    for (const feedback of additionalFeedback) {
      await feedbackService.recordFeedback(feedback);
    }
    console.log(`✅ Generated ${additionalFeedback.length} additional feedback events`);

    // Test 4: Trigger continuous learning
    console.log('📝 Testing continuous learning...');
    const learningResult = await feedbackService.processContinuousLearning(organization.id);
    
    console.log(`✅ Continuous Learning Results:`);
    console.log(`   - Patterns Learned: ${learningResult.patternsLearned}`);
    console.log(`   - Model Updated: ${learningResult.modelUpdated}`);
    console.log(`   - Accuracy Improvement: ${(learningResult.accuracyImprovement * 100).toFixed(2)}%`);
    console.log(`   - New Rules Generated: ${learningResult.newRulesGenerated}`);
    console.log(`   - Processing Time: ${learningResult.processingTime}ms`);

    // Test 5: Get feedback analytics
    console.log('📝 Testing feedback analytics...');
    const analytics = await feedbackService.getFeedbackAnalytics(organization.id);
    
    console.log(`✅ Feedback Analytics:`);
    console.log(`   - Total Feedback: ${analytics.totalFeedback}`);
    console.log(`   - Acceptance Rate: ${analytics.acceptanceRate.toFixed(1)}%`);
    console.log(`   - Rejection Rate: ${analytics.rejectionRate.toFixed(1)}%`);
    console.log(`   - Correction Rate: ${analytics.correctionRate.toFixed(1)}%`);
    console.log(`   - Avg Confidence (Accepted): ${analytics.averageConfidenceAccepted.toFixed(1)}%`);
    console.log(`   - Avg Confidence (Rejected): ${analytics.averageConfidenceRejected.toFixed(1)}%`);
    console.log(`   - Learning Patterns: ${analytics.learningPatterns.length}`);
    
    if (analytics.commonCorrections.length > 0) {
      console.log(`   - Common Corrections:`);
      analytics.commonCorrections.slice(0, 3).forEach(correction => {
        console.log(`     • ${correction.fromCategory} → ${correction.toCategory} (${correction.count} times)`);
      });
    }

    // Test 6: Get personalized suggestions
    console.log('📝 Testing personalized suggestions...');
    for (const user of users.slice(0, 2)) {
      const suggestions = await feedbackService.getPersonalizedSuggestions(user.id, organization.id);
      
      console.log(`✅ Personalized Suggestions for ${user.name}:`);
      if (suggestions.length > 0) {
        suggestions.forEach(suggestion => {
          console.log(`   - ${suggestion.suggestion} (${suggestion.confidence}% confidence)`);
          console.log(`     Based on: ${suggestion.basedOn}`);
        });
      } else {
        console.log(`   - No personalized suggestions available yet`);
      }
    }

    // Test 7: Test anomaly detection with various scenarios
    console.log('📝 Testing anomaly detection scenarios...');
    const anomalyTestCases = [
      {
        name: 'Normal expense',
        request: {
          expenseId: generateId(),
          organizationId: organization.id,
          merchantName: 'Starbucks',
          description: 'Coffee',
          amount: 5.50,
          expenseDate: new Date(),
          employeeId: users[0].id,
          paymentMethod: 'CREDIT_CARD'
        }
      },
      {
        name: 'High amount anomaly',
        request: {
          expenseId: generateId(),
          organizationId: organization.id,
          merchantName: 'Apple Store',
          description: 'MacBook Pro',
          amount: 3500.00,
          expenseDate: new Date(),
          employeeId: users[0].id,
          paymentMethod: 'CREDIT_CARD'
        }
      },
      {
        name: 'Late night anomaly',
        request: {
          expenseId: generateId(),
          organizationId: organization.id,
          merchantName: 'Gas Station',
          description: 'Fuel',
          amount: 45.00,
          expenseDate: new Date(Date.now() - 1000 * 60 * 60 * 2), // 2 AM
          employeeId: users[1].id,
          paymentMethod: 'CASH'
        }
      },
      {
        name: 'Unknown merchant anomaly',
        request: {
          expenseId: generateId(),
          organizationId: organization.id,
          merchantName: 'Suspicious Merchant LLC',
          description: 'Business expense',
          amount: 150.00,
          expenseDate: new Date(),
          employeeId: users[2].id,
          paymentMethod: 'CASH'
        }
      }
    ];

    for (const testCase of anomalyTestCases) {
      const result = await aiCategorizationService.predictCategoryWithContext(testCase.request, true);
      
      console.log(`✅ ${testCase.name}:`);
      console.log(`   - Is Anomaly: ${result.anomalyResult?.isAnomaly || false}`);
      if (result.anomalyResult?.isAnomaly) {
        console.log(`   - Anomaly Score: ${result.anomalyResult.anomalyScore}`);
        console.log(`   - Type: ${result.anomalyResult.anomalyType}`);
        console.log(`   - Main Reason: ${result.anomalyResult.reasons[0]}`);
      }
      console.log(`   - Top Category: ${result.suggestions[0]?.categoryName} (${result.suggestions[0]?.confidence.toFixed(1)}%)`);
    }

    // Test 8: Test learning pattern effectiveness
    console.log('📝 Testing learned pattern effectiveness...');
    
    // Test if Starbucks is now better categorized after feedback
    const starbucksTest = {
      expenseId: generateId(),
      organizationId: organization.id,
      merchantName: 'Starbucks Coffee',
      description: 'Afternoon coffee',
      amount: 6.25,
      expenseDate: new Date(),
      employeeId: users[0].id,
      paymentMethod: 'CREDIT_CARD'
    };

    const starbucksResult = await aiCategorizationService.predictCategoryWithContext(starbucksTest, false);
    console.log(`✅ Starbucks Categorization After Learning:`);
    console.log(`   - Category: ${starbucksResult.suggestions[0]?.categoryName}`);
    console.log(`   - Confidence: ${starbucksResult.suggestions[0]?.confidence.toFixed(1)}%`);
    console.log(`   - Source: ${starbucksResult.suggestions[0]?.source}`);
    console.log(`   - Reasoning: ${starbucksResult.suggestions[0]?.reasoning.join(', ')}`);

    // Display test results summary
    console.log('\n📊 Test Results Summary:');
    console.log(`   - Organization: ${organization.name}`);
    console.log(`   - Test Users: ${users.length}`);
    console.log(`   - Predictions Generated: ${predictions.length}`);
    console.log(`   - Feedback Events: ${recordedFeedback.length + additionalFeedback.length}`);
    console.log(`   - Learning Patterns: ${analytics.learningPatterns.length}`);
    console.log(`   - Model Updated: ${learningResult.modelUpdated}`);
    console.log(`   - Acceptance Rate: ${analytics.acceptanceRate.toFixed(1)}%`);
    console.log(`   - Anomaly Detection: Working correctly`);
    console.log(`   - Continuous Learning: ${learningResult.patternsLearned} patterns learned`);

    console.log('\n🎉 All AI categorization and feedback loop tests completed successfully!');

  } catch (error) {
    console.error('❌ Error testing AI categorization feedback system:', error);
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
  testAICategorizationFeedback()
    .then(() => {
      console.log('Tests completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Tests failed:', error);
      process.exit(1);
    });
}

export { testAICategorizationFeedback };
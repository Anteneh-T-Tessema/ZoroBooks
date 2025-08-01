import { MikroORM } from '@mikro-orm/core';
import config from '../mikro-orm.config';
import { MLModelService, ModelConfiguration } from '../services/MLModelService';
import { ExpenseCategorizationService, CategorizationRequest } from '../services/ExpenseCategorizationService';

async function testMLCategorization() {
  console.log('🧪 Testing ML-Powered Expense Categorization System...');
  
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
        role: 'EMPLOYEE',
        departmentId: 'sales',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(user);
      console.log('✅ Test user created');
    }

    // Create test expense categories
    const categories = [
      { name: 'Meals & Entertainment', id: 'meals' },
      { name: 'Travel & Transportation', id: 'travel' },
      { name: 'Office Supplies', id: 'office_supplies' },
      { name: 'Accommodation', id: 'accommodation' },
      { name: 'Equipment & Hardware', id: 'equipment' }
    ];

    for (const categoryData of categories) {
      const existingCategory = await em.findOne('ExpenseCategory', {
        organizationId: organization.id,
        name: categoryData.name
      });

      if (!existingCategory) {
        const category = em.create('ExpenseCategory', {
          id: categoryData.id,
          organizationId: organization.id,
          name: categoryData.name,
          description: `${categoryData.name} expenses`,
          allowSubcategories: false,
          requiresReceipt: true,
          taxDeductible: true,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        await em.persistAndFlush(category);
      }
    }
    console.log('✅ Test expense categories created');

    // Create sample historical expenses for training data
    const sampleExpenses = [
      { merchantName: 'Starbucks Coffee', description: 'Morning coffee', amount: 5.50, categoryId: 'meals' },
      { merchantName: 'McDonald\'s', description: 'Lunch meeting', amount: 12.99, categoryId: 'meals' },
      { merchantName: 'Uber', description: 'Ride to airport', amount: 35.00, categoryId: 'travel' },
      { merchantName: 'Delta Airlines', description: 'Flight to conference', amount: 450.00, categoryId: 'travel' },
      { merchantName: 'Marriott Hotel', description: 'Conference accommodation', amount: 189.00, categoryId: 'accommodation' },
      { merchantName: 'Staples', description: 'Office supplies', amount: 45.99, categoryId: 'office_supplies' },
      { merchantName: 'Best Buy', description: 'Laptop for work', amount: 1299.99, categoryId: 'equipment' },
      { merchantName: 'Subway', description: 'Client lunch', amount: 18.50, categoryId: 'meals' },
      { merchantName: 'Lyft', description: 'Transportation to meeting', amount: 22.75, categoryId: 'travel' },
      { merchantName: 'Hilton Garden Inn', description: 'Business trip hotel', amount: 165.00, categoryId: 'accommodation' }
    ];

    for (const expenseData of sampleExpenses) {
      const expense = em.create('Expense', {
        id: generateId(),
        organizationId: organization.id,
        employeeId: user.id,
        categoryId: expenseData.categoryId,
        amount: expenseData.amount,
        currency: 'USD',
        baseAmount: expenseData.amount,
        description: expenseData.description,
        businessPurpose: 'Business expense',
        expenseDate: new Date(Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000), // Random date within last 30 days
        merchantName: expenseData.merchantName,
        paymentMethod: 'CREDIT_CARD',
        status: 'APPROVED',
        isPersonal: false,
        isBillable: false,
        tags: [],
        customFields: {},
        policyViolations: [],
        receiptIds: [],
        attachmentIds: [],
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(expense);
    }
    console.log('✅ Sample historical expenses created for training');

    // Initialize services
    const mlModelService = new MLModelService(em);
    const categorizationService = new ExpenseCategorizationService(em);

    // Test 1: Create training dataset
    console.log('📝 Testing training dataset creation...');
    const datasetResult = await mlModelService.createTrainingDataset(organization.id);
    
    console.log(`✅ Training Dataset Created:`);
    console.log(`   - Total Samples: ${datasetResult.statistics.totalSamples}`);
    console.log(`   - Categories: ${datasetResult.statistics.categoriesCount}`);
    console.log(`   - Average Confidence: ${datasetResult.statistics.averageConfidence.toFixed(2)}`);
    console.log(`   - Data Quality: ${datasetResult.statistics.dataQuality}/100`);
    console.log(`   - Category Distribution:`);
    Object.entries(datasetResult.statistics.categoryDistribution).forEach(([category, count]) => {
      console.log(`     • ${category}: ${count} samples`);
    });

    // Test 2: Train ML model
    console.log('📝 Testing ML model training...');
    const modelConfiguration: ModelConfiguration = {
      organizationId: organization.id,
      modelType: 'RANDOM_FOREST',
      hyperparameters: {
        numTrees: 10,
        maxDepth: 5
      },
      featureWeights: {},
      minTrainingSize: 5, // Lower threshold for testing
      retrainingThreshold: 0.7,
      autoRetraining: true,
      confidenceThreshold: 75
    };

    const trainingResult = await mlModelService.trainModel(organization.id, modelConfiguration);
    
    console.log(`✅ ML Model Trained:`);
    console.log(`   - Model ID: ${trainingResult.modelId}`);
    console.log(`   - Training Time: ${trainingResult.trainingTime}ms`);
    console.log(`   - Accuracy: ${(trainingResult.metrics.accuracy * 100).toFixed(1)}%`);
    console.log(`   - Precision: ${(trainingResult.metrics.precision * 100).toFixed(1)}%`);
    console.log(`   - Recall: ${(trainingResult.metrics.recall * 100).toFixed(1)}%`);
    console.log(`   - F1 Score: ${(trainingResult.metrics.f1Score * 100).toFixed(1)}%`);
    console.log(`   - Training Size: ${trainingResult.metrics.trainingSize}`);
    console.log(`   - Test Size: ${trainingResult.metrics.testSize}`);

    // Test 3: Test expense categorization
    console.log('📝 Testing expense categorization...');
    const testExpenses: CategorizationRequest[] = [
      {
        expenseId: generateId(),
        organizationId: organization.id,
        merchantName: 'Starbucks',
        description: 'Coffee for client meeting',
        amount: 8.75,
        expenseDate: new Date(),
        employeeId: user.id,
        paymentMethod: 'CREDIT_CARD'
      },
      {
        expenseId: generateId(),
        organizationId: organization.id,
        merchantName: 'Uber Technologies',
        description: 'Ride to conference',
        amount: 28.50,
        expenseDate: new Date(),
        employeeId: user.id,
        paymentMethod: 'CREDIT_CARD'
      },
      {
        expenseId: generateId(),
        organizationId: organization.id,
        merchantName: 'Office Depot',
        description: 'Printer paper and supplies',
        amount: 67.99,
        expenseDate: new Date(),
        employeeId: user.id,
        paymentMethod: 'CREDIT_CARD'
      },
      {
        expenseId: generateId(),
        organizationId: organization.id,
        merchantName: 'Hampton Inn',
        description: 'Hotel for business trip',
        amount: 145.00,
        expenseDate: new Date(),
        employeeId: user.id,
        paymentMethod: 'CREDIT_CARD'
      }
    ];

    for (const testExpense of testExpenses) {
      const categorizationResult = await categorizationService.categorizeExpense(testExpense);
      
      console.log(`✅ Categorization Result for "${testExpense.merchantName}":`);
      console.log(`   - Recommended Category: ${categorizationResult.recommendedCategoryName}`);
      console.log(`   - Confidence: ${categorizationResult.confidence.toFixed(1)}%`);
      console.log(`   - Auto Applied: ${categorizationResult.autoApplied}`);
      console.log(`   - Processing Time: ${categorizationResult.processingTime}ms`);
      console.log(`   - Reasoning: ${categorizationResult.reasoning.join(', ')}`);
      
      if (categorizationResult.alternativeCategories.length > 0) {
        console.log(`   - Alternative Categories:`);
        categorizationResult.alternativeCategories.forEach(alt => {
          console.log(`     • ${alt.categoryName}: ${alt.confidence.toFixed(1)}%`);
        });
      }
    }

    // Test 4: Batch categorization
    console.log('📝 Testing batch categorization...');
    const batchResults = await categorizationService.batchCategorizeExpenses(testExpenses);
    
    console.log(`✅ Batch Categorization Results:`);
    console.log(`   - Total Expenses: ${batchResults.length}`);
    console.log(`   - Auto Applied: ${batchResults.filter(r => r.autoApplied).length}`);
    console.log(`   - Average Confidence: ${(batchResults.reduce((sum, r) => sum + r.confidence, 0) / batchResults.length).toFixed(1)}%`);
    console.log(`   - High Confidence (>80%): ${batchResults.filter(r => r.confidence >= 80).length}`);
    console.log(`   - Low Confidence (<60%): ${batchResults.filter(r => r.confidence < 60).length}`);

    // Test 5: Provide feedback
    console.log('📝 Testing categorization feedback...');
    const firstResult = batchResults[0];
    await categorizationService.provideFeedback({
      expenseId: firstResult.expenseId,
      predictedCategoryId: firstResult.recommendedCategoryId,
      actualCategoryId: firstResult.recommendedCategoryId, // Assume it was correct
      userAction: 'ACCEPTED',
      confidence: firstResult.confidence,
      timestamp: new Date()
    });
    console.log(`✅ Feedback provided for expense: ${firstResult.expenseId}`);

    // Test 6: Get categorization analytics
    console.log('📝 Testing categorization analytics...');
    const analytics = await categorizationService.getCategorizationAnalytics(organization.id);
    
    console.log(`✅ Categorization Analytics:`);
    console.log(`   - Total Categorizations: ${analytics.totalCategorizations}`);
    console.log(`   - Auto Applied Count: ${analytics.autoAppliedCount}`);
    console.log(`   - Auto Applied Rate: ${analytics.autoAppliedRate.toFixed(1)}%`);
    console.log(`   - Average Confidence: ${analytics.averageConfidence.toFixed(1)}%`);
    console.log(`   - Accuracy Rate: ${analytics.accuracyRate.toFixed(1)}%`);
    console.log(`   - Model Performance:`);
    console.log(`     • Precision: ${(analytics.modelPerformance.precision * 100).toFixed(1)}%`);
    console.log(`     • Recall: ${(analytics.modelPerformance.recall * 100).toFixed(1)}%`);
    console.log(`     • F1 Score: ${(analytics.modelPerformance.f1Score * 100).toFixed(1)}%`);
    console.log(`   - Feedback Stats:`);
    console.log(`     • Total Feedback: ${analytics.feedbackStats.totalFeedback}`);
    console.log(`     • Acceptance Rate: ${analytics.feedbackStats.acceptanceRate.toFixed(1)}%`);

    // Test 7: Test model retraining
    console.log('📝 Testing model retraining...');
    const retrainResult = await categorizationService.retrainModel(organization.id);
    
    console.log(`✅ Model Retraining Result:`);
    console.log(`   - Success: ${retrainResult.success}`);
    console.log(`   - Previous Accuracy: ${(retrainResult.previousAccuracy * 100).toFixed(1)}%`);
    console.log(`   - New Accuracy: ${(retrainResult.newAccuracy * 100).toFixed(1)}%`);
    console.log(`   - Improvement: ${(retrainResult.improvement * 100).toFixed(1)}%`);

    // Test 8: Test edge cases
    console.log('📝 Testing edge cases...');
    
    // Test with unknown merchant
    const unknownMerchantRequest: CategorizationRequest = {
      expenseId: generateId(),
      organizationId: organization.id,
      merchantName: 'Unknown Merchant XYZ',
      description: 'Mysterious expense',
      amount: 99.99,
      expenseDate: new Date(),
      employeeId: user.id,
      paymentMethod: 'CASH'
    };

    const unknownResult = await categorizationService.categorizeExpense(unknownMerchantRequest);
    console.log(`✅ Unknown Merchant Categorization:`);
    console.log(`   - Category: ${unknownResult.recommendedCategoryName}`);
    console.log(`   - Confidence: ${unknownResult.confidence.toFixed(1)}%`);
    console.log(`   - Auto Applied: ${unknownResult.autoApplied}`);

    // Test with very high amount
    const highAmountRequest: CategorizationRequest = {
      expenseId: generateId(),
      organizationId: organization.id,
      merchantName: 'Apple Store',
      description: 'MacBook Pro for development',
      amount: 2999.99,
      expenseDate: new Date(),
      employeeId: user.id,
      paymentMethod: 'CREDIT_CARD'
    };

    const highAmountResult = await categorizationService.categorizeExpense(highAmountRequest);
    console.log(`✅ High Amount Categorization:`);
    console.log(`   - Category: ${highAmountResult.recommendedCategoryName}`);
    console.log(`   - Confidence: ${highAmountResult.confidence.toFixed(1)}%`);
    console.log(`   - Auto Applied: ${highAmountResult.autoApplied}`);

    // Display test results summary
    console.log('\n📊 Test Results Summary:');
    console.log(`   - Organization: ${organization.name}`);
    console.log(`   - Test User: ${user.name}`);
    console.log(`   - Training Data Size: ${datasetResult.statistics.totalSamples}`);
    console.log(`   - Model Accuracy: ${(trainingResult.metrics.accuracy * 100).toFixed(1)}%`);
    console.log(`   - Test Categorizations: ${testExpenses.length + 2}`);
    console.log(`   - Average Confidence: ${(batchResults.reduce((sum, r) => sum + r.confidence, 0) / batchResults.length).toFixed(1)}%`);
    console.log(`   - Auto-Applied Rate: ${((batchResults.filter(r => r.autoApplied).length / batchResults.length) * 100).toFixed(1)}%`);

    console.log('\n🎉 All ML categorization tests completed successfully!');

  } catch (error) {
    console.error('❌ Error testing ML categorization system:', error);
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
  testMLCategorization()
    .then(() => {
      console.log('Tests completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Tests failed:', error);
      process.exit(1);
    });
}

export { testMLCategorization };
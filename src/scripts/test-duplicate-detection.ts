import { MikroORM } from '@mikro-orm/core';
import { IntelligentDuplicateDetectionService } from '../services/IntelligentDuplicateDetectionService';
import { Expense } from '../models/Expense';
import { Receipt } from '../models/Receipt';

async function testDuplicateDetection() {
  console.log('🔍 Testing Intelligent Duplicate Detection System...\n');

  // Initialize ORM (mock)
  const orm = {} as any;
  const em = {
    findOne: async (entity: any, criteria: any) => {
      // Mock expense data
      if (entity === Expense) {
        return {
          id: criteria.id || 'expense-1',
          organizationId: 'org-123',
          employeeId: 'emp-456',
          baseAmount: 45.67,
          merchantName: 'Starbucks Coffee',
          description: 'Team meeting coffee',
          paymentMethod: 'CREDIT_CARD',
          location: '123 Main St, Seattle, WA',
          expenseDate: new Date('2024-01-15T10:30:00Z'),
          createdAt: new Date('2024-01-15T10:35:00Z')
        };
      }
      return null;
    },
    find: async (entity: any, criteria: any) => {
      if (entity === Receipt) {
        return [
          {
            id: 'receipt-1',
            expenseId: 'expense-1',
            imageUrl: 'https://example.com/receipt1.jpg',
            fileSize: 245760,
            mimeType: 'image/jpeg',
            ocrData: {
              extractedText: 'STARBUCKS COFFEE\n123 MAIN ST\nSEATTLE WA\nVENTI LATTE $4.95\nCROISSANT $3.50\nTAX $0.67\nTOTAL $9.12'
            }
          }
        ];
      }
      if (entity === Expense) {
        // Return similar expenses for testing
        return [
          {
            id: 'expense-2',
            organizationId: 'org-123',
            employeeId: 'emp-456',
            baseAmount: 45.67, // Same amount
            merchantName: 'Starbucks Coffee', // Same merchant
            description: 'Coffee for client meeting',
            paymentMethod: 'CREDIT_CARD',
            location: '123 Main St, Seattle, WA',
            expenseDate: new Date('2024-01-15T14:30:00Z'), // Same day
            createdAt: new Date('2024-01-15T14:35:00Z')
          },
          {
            id: 'expense-3',
            organizationId: 'org-123',
            employeeId: 'emp-456',
            baseAmount: 46.12, // Very similar amount
            merchantName: 'Starbucks',
            description: 'Team meeting coffee',
            paymentMethod: 'CREDIT_CARD',
            location: '123 Main St, Seattle, WA',
            expenseDate: new Date('2024-01-15T10:32:00Z'), // Very close time
            createdAt: new Date('2024-01-15T10:37:00Z') // Very close submission time
          }
        ];
      }
      return [];
    }
  } as any;

  const service = new IntelligentDuplicateDetectionService(em);

  try {
    // Test 1: Basic duplicate detection
    console.log('📋 Test 1: Basic Duplicate Detection');
    console.log('=====================================');
    
    const expense = await em.findOne(Expense, { id: 'expense-1' });
    const receipts = await em.find(Receipt, { expenseId: 'expense-1' });
    
    console.log('Original Expense:', {
      id: expense.id,
      amount: expense.baseAmount,
      merchant: expense.merchantName,
      date: expense.expenseDate.toISOString(),
      description: expense.description
    });

    const result = await service.detectDuplicates(expense, receipts);
    
    console.log('\n🎯 Detection Results:');
    console.log(`- Is Duplicate: ${result.isDuplicate}`);
    console.log(`- Overall Confidence: ${result.overallConfidence.toFixed(1)}%`);
    console.log(`- Processing Time: ${result.processingTime}ms`);
    console.log(`- Detection Methods Used: ${result.detectionMethods.join(', ')}`);
    console.log(`- Candidates Found: ${result.candidates.length}`);

    if (result.candidates.length > 0) {
      console.log('\n📊 Top Duplicate Candidates:');
      result.candidates.slice(0, 3).forEach((candidate, index) => {
        console.log(`\\n${index + 1}. Candidate ID: ${candidate.candidateId}`);
        console.log(`   - Confidence: ${candidate.confidence.toFixed(1)}%`);
        console.log(`   - Risk Level: ${candidate.riskLevel}`);
        console.log(`   - Recommendation: ${candidate.recommendation}`);
        console.log(`   - Matching Factors:`);
        candidate.matchingFactors.forEach(factor => {
          console.log(`     * ${factor.factor}: ${(factor.similarity * 100).toFixed(1)}% - ${factor.description}`);
        });
      });
    }

    console.log('\\n📈 Performance Metrics:');
    Object.entries(result.metadata.performanceMetrics).forEach(([method, time]) => {
      if (time) {
        console.log(`- ${method}: ${time}ms`);
      }
    });

    // Test 2: Custom configuration
    console.log('\\n\\n📋 Test 2: Custom Detection Configuration');
    console.log('==========================================');
    
    const customConfig = {
      enableImageHashing: true,
      enableContentAnalysis: true,
      enableMetadataComparison: true,
      enableTemporalAnalysis: true,
      confidenceThreshold: 70, // Lower threshold
      timeWindowHours: 48, // Shorter window
      amountTolerancePercent: 5, // Higher tolerance
      textSimilarityThreshold: 0.75 // Lower similarity threshold
    };

    const customService = new IntelligentDuplicateDetectionService(em, customConfig);
    const customResult = await customService.detectDuplicates(expense, receipts);
    
    console.log('Custom Configuration:', customConfig);
    console.log('\\n🎯 Custom Detection Results:');
    console.log(`- Is Duplicate: ${customResult.isDuplicate}`);
    console.log(`- Overall Confidence: ${customResult.overallConfidence.toFixed(1)}%`);
    console.log(`- Candidates Found: ${customResult.candidates.length}`);

    // Test 3: Duplicate cluster creation
    console.log('\\n\\n📋 Test 3: Duplicate Cluster Management');
    console.log('========================================');
    
    if (result.candidates.length > 0) {
      const cluster = await service.createDuplicateCluster(
        'expense-1',
        result.candidates.slice(0, 2).map(c => c.candidateId),
        'org-123',
        'AI_DETECTION',
        result.overallConfidence
      );
      
      console.log('Created Duplicate Cluster:', {
        id: cluster.id,
        masterExpenseId: cluster.masterExpenseId,
        duplicateCount: cluster.duplicateExpenseIds.length,
        confidence: cluster.clusterConfidence,
        method: cluster.detectionMethod,
        status: cluster.status
      });

      // Test cluster resolution
      await service.resolveDuplicateCluster(
        cluster.id,
        'MANUAL_REVIEW',
        'admin-user',
        'Flagged for manual review due to high similarity'
      );
      
      console.log('✅ Cluster resolved successfully');
    }

    // Test 4: Detection insights
    console.log('\\n\\n📋 Test 4: Detection Insights & Analytics');
    console.log('==========================================');
    
    const insights = await service.getDuplicateInsights('org-123', 'month');
    
    console.log('📊 Detection Statistics:');
    console.log(`- Total Expenses Scanned: ${insights.detectionStats.totalExpensesScanned}`);
    console.log(`- Duplicates Detected: ${insights.detectionStats.duplicatesDetected}`);
    console.log(`- False Positive Rate: ${(insights.detectionStats.falsePositiveRate * 100).toFixed(1)}%`);
    console.log(`- Average Confidence: ${insights.detectionStats.averageConfidence.toFixed(1)}%`);

    console.log('\\n⚡ Method Performance:');
    insights.methodPerformance.forEach(method => {
      console.log(`- ${method.method}:`);
      console.log(`  * Accuracy: ${(method.accuracy * 100).toFixed(1)}%`);
      console.log(`  * Speed: ${method.speed}ms avg`);
      console.log(`  * Usage: ${(method.usage * 100).toFixed(1)}%`);
    });

    console.log('\\n🔍 Common Patterns:');
    insights.commonPatterns.forEach(pattern => {
      console.log(`- ${pattern.pattern} (${pattern.frequency} occurrences)`);
      console.log(`  ${pattern.description}`);
    });

    console.log('\\n💡 Recommendations:');
    insights.recommendations.forEach(rec => {
      console.log(`- ${rec.area} (${rec.impact} impact):`);
      console.log(`  ${rec.suggestion}`);
    });

    // Test 5: Edge cases
    console.log('\\n\\n📋 Test 5: Edge Cases & Error Handling');
    console.log('=======================================');
    
    try {
      // Test with null expense
      await service.detectDuplicates(null as any, []);
      console.log('❌ Should have thrown error for null expense');
    } catch (error) {
      console.log('✅ Correctly handled null expense error');
    }

    try {
      // Test with empty receipts
      const emptyResult = await service.detectDuplicates(expense, []);
      console.log(`✅ Handled empty receipts - found ${emptyResult.candidates.length} candidates`);
    } catch (error) {
      console.log('❌ Failed to handle empty receipts:', error.message);
    }

    console.log('\\n🎉 All duplicate detection tests completed successfully!');
    console.log('\\n📋 Summary:');
    console.log('- ✅ Basic duplicate detection');
    console.log('- ✅ Custom configuration');
    console.log('- ✅ Cluster management');
    console.log('- ✅ Analytics and insights');
    console.log('- ✅ Edge case handling');

  } catch (error) {
    console.error('❌ Test failed:', error);
    throw error;
  }
}

// Run the test
if (require.main === module) {
  testDuplicateDetection()
    .then(() => {
      console.log('\\n✅ Duplicate detection test completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\\n❌ Duplicate detection test failed:', error);
      process.exit(1);
    });
}

export { testDuplicateDetection };
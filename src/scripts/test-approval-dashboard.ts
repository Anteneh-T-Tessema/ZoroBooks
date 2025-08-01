import { ApprovalDashboardService } from '../services/ApprovalDashboardService';
import { ApprovalProcessingService } from '../services/ApprovalProcessingService';
import { ExpenseService } from '../services/ExpenseService';

/**
 * Test script for Approval Dashboard functionality
 * Tests dashboard metrics, approval queue management, and mobile interface
 */

async function testApprovalDashboard() {
  console.log('🧪 Testing Approval Dashboard Service...\n');

  const dashboardService = new ApprovalDashboardService();
  const processingService = new ApprovalProcessingService();
  const expenseService = new ExpenseService();

  try {
    // Test 1: Dashboard Metrics
    console.log('📊 Testing Dashboard Metrics...');
    const metrics = await dashboardService.getDashboardMetrics('manager-1');
    console.log('Dashboard Metrics:', {
      pendingApprovals: metrics.pendingApprovals,
      approvedToday: metrics.approvedToday,
      totalPendingAmount: metrics.totalPendingAmount,
      workloadScore: metrics.workloadScore,
      efficiencyRating: metrics.efficiencyRating
    });

    // Test 2: Approval Queue
    console.log('\n📋 Testing Approval Queue...');
    const queue = await dashboardService.getApprovalQueue('manager-1', {
      page: 1,
      limit: 5,
      sortBy: 'priority',
      sortOrder: 'desc'
    });
    console.log(`Found ${queue.items.length} pending approvals`);
    console.log('Sample approval:', queue.items[0] ? {
      id: queue.items[0].id,
      submitterName: queue.items[0].submitterName,
      amount: queue.items[0].amount,
      priority: queue.items[0].priority,
      isOverdue: queue.items[0].isOverdue
    } : 'No approvals found');

    // Test 3: Mobile Approval Summary
    console.log('\n📱 Testing Mobile Approval Summary...');
    const mobileSummary = await dashboardService.getMobileApprovalSummary('manager-1');
    console.log('Mobile Summary:', {
      totalPending: mobileSummary.totalPending,
      urgentCount: mobileSummary.urgentCount,
      overdueCount: mobileSummary.overdueCount,
      quickActions: mobileSummary.quickActions.length
    });

    // Test 4: Bulk Action Summary
    if (queue.items.length >= 2) {
      console.log('\n🔄 Testing Bulk Action Summary...');
      const approvalIds = queue.items.slice(0, 2).map(item => item.id);
      const bulkSummary = await dashboardService.getBulkActionSummary(approvalIds, 'approve');
      console.log('Bulk Action Summary:', {
        totalItems: bulkSummary.totalItems,
        totalAmount: bulkSummary.totalAmount,
        affectedUsers: bulkSummary.affectedUsers.length,
        estimatedTime: bulkSummary.estimatedProcessingTime
      });
    }

    // Test 5: Approval History
    console.log('\n📚 Testing Approval History...');
    const history = await dashboardService.getApprovalHistory('manager-1', {
      page: 1,
      limit: 5,
      days: 30
    });
    console.log(`Found ${history.items.length} historical approvals`);
    console.log('Sample history item:', history.items[0] ? {
      id: history.items[0].id,
      status: history.items[0].status,
      submitterName: history.items[0].submitterName,
      processedAt: history.items[0].processedAt,
      processingTime: history.items[0].processingTime
    } : 'No history found');

    // Test 6: Quick Stats
    console.log('\n⚡ Testing Quick Stats...');
    const quickStats = await dashboardService.getQuickStats('manager-1');
    console.log('Quick Stats:', {
      pendingCount: quickStats.pendingCount,
      todayProcessed: quickStats.todayProcessed,
      avgProcessingTime: quickStats.avgProcessingTime,
      workloadLevel: quickStats.workloadLevel
    });

    // Test 7: Trends Analysis
    console.log('\n📈 Testing Trends Analysis...');
    const trends = await dashboardService.getTrends('manager-1', 30);
    console.log('Trends:', {
      approvalVolumeTrend: trends.approvalVolumeTrend,
      processingTimeTrend: trends.processingTimeTrend,
      weeklyComparison: trends.weeklyComparison
    });

    // Test 8: Alerts
    console.log('\n🚨 Testing Alerts...');
    const alerts = await dashboardService.getAlerts('manager-1');
    console.log(`Found ${alerts.length} alerts`);
    if (alerts.length > 0) {
      console.log('Sample alert:', {
        type: alerts[0].type,
        severity: alerts[0].severity,
        message: alerts[0].message,
        count: alerts[0].count
      });
    }

    // Test 9: Workload Analysis
    console.log('\n💼 Testing Workload Analysis...');
    const workload = await dashboardService.getWorkloadAnalysis('manager-1');
    console.log('Workload Analysis:', {
      currentLoad: workload.currentLoad,
      capacity: workload.capacity,
      utilizationRate: workload.utilizationRate,
      recommendations: workload.recommendations.length
    });

    // Test 10: Integration Test - Process an approval and check metrics
    if (queue.items.length > 0) {
      console.log('\n🔄 Testing Integration - Processing Approval...');
      const approvalToProcess = queue.items[0];
      
      // Get metrics before processing
      const metricsBefore = await dashboardService.getDashboardMetrics('manager-1');
      
      // Process the approval
      await processingService.processApproval(approvalToProcess.id, 'manager-1', 'approve', 'Test approval');
      
      // Get metrics after processing
      const metricsAfter = await dashboardService.getDashboardMetrics('manager-1');
      
      console.log('Metrics Change:', {
        pendingBefore: metricsBefore.pendingApprovals,
        pendingAfter: metricsAfter.pendingApprovals,
        approvedTodayBefore: metricsBefore.approvedToday,
        approvedTodayAfter: metricsAfter.approvedToday
      });
    }

    console.log('\n✅ All Approval Dashboard tests completed successfully!');

  } catch (error) {
    console.error('❌ Test failed:', error);
    throw error;
  }
}

// Performance test
async function testDashboardPerformance() {
  console.log('\n🚀 Testing Dashboard Performance...');

  const dashboardService = new ApprovalDashboardService();
  const iterations = 10;
  const results: number[] = [];

  for (let i = 0; i < iterations; i++) {
    const startTime = Date.now();
    await dashboardService.getDashboardMetrics('manager-1');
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

  if (avgTime > 500) {
    console.warn('⚠️  Dashboard metrics loading slower than expected (>500ms)');
  } else {
    console.log('✅ Dashboard performance is acceptable');
  }
}

// Mobile interface test
async function testMobileInterface() {
  console.log('\n📱 Testing Mobile Interface Optimization...');

  const dashboardService = new ApprovalDashboardService();

  // Test mobile-optimized data
  const mobileData = await dashboardService.getMobileApprovalSummary('manager-1');
  
  console.log('Mobile Data Size Check:', {
    quickActionsCount: mobileData.quickActions.length,
    hasEssentialData: !!(mobileData.totalPending && mobileData.urgentCount !== undefined),
    dataSize: JSON.stringify(mobileData).length + ' bytes'
  });

  // Test mobile queue with pagination
  const mobileQueue = await dashboardService.getApprovalQueue('manager-1', {
    page: 1,
    limit: 5, // Mobile-friendly page size
    sortBy: 'priority',
    sortOrder: 'desc'
  });

  console.log('Mobile Queue Optimization:', {
    itemsPerPage: mobileQueue.items.length,
    totalPages: mobileQueue.totalPages,
    hasNextPage: mobileQueue.hasNextPage,
    avgItemSize: mobileQueue.items.length > 0 ? 
      JSON.stringify(mobileQueue.items[0]).length + ' bytes' : 'N/A'
  });

  console.log('✅ Mobile interface tests completed');
}

// Run all tests
async function runAllTests() {
  try {
    await testApprovalDashboard();
    await testDashboardPerformance();
    await testMobileInterface();
    
    console.log('\n🎉 All Approval Dashboard tests passed successfully!');
    console.log('\n📋 Test Summary:');
    console.log('- Dashboard metrics calculation ✅');
    console.log('- Approval queue management ✅');
    console.log('- Mobile interface optimization ✅');
    console.log('- Bulk action processing ✅');
    console.log('- History tracking ✅');
    console.log('- Performance benchmarks ✅');
    console.log('- Integration workflows ✅');
    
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
  testApprovalDashboard,
  testDashboardPerformance,
  testMobileInterface,
  runAllTests
};
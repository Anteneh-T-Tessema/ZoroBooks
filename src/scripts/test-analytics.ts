import { MikroORM } from '@mikro-orm/core';
import { InvoiceAnalyticsService } from '../services/InvoiceAnalyticsService';
import mikroOrmConfig from '../config/mikro-orm.config';

async function testAnalytics() {
  console.log('🔍 Testing Invoice Analytics Service...');

  try {
    // Initialize MikroORM
    const orm = await MikroORM.init(mikroOrmConfig);
    const em = orm.em.fork();

    // Initialize analytics service
    const analyticsService = new InvoiceAnalyticsService(em);

    // Test filters
    const filters = {
      organizationId: 'test-org-id',
      startDate: new Date('2024-01-01'),
      endDate: new Date('2024-12-31')
    };

    console.log('📊 Testing Invoice Status Summary...');
    try {
      const statusSummary = await analyticsService.getInvoiceStatusSummary(filters);
      console.log('✅ Status Summary:', JSON.stringify(statusSummary, null, 2));
    } catch (error) {
      console.log('❌ Status Summary Error:', error);
    }

    console.log('📈 Testing Sales Performance Metrics...');
    try {
      const salesMetrics = await analyticsService.getSalesPerformanceMetrics(filters);
      console.log('✅ Sales Metrics:', JSON.stringify(salesMetrics, null, 2));
    } catch (error) {
      console.log('❌ Sales Metrics Error:', error);
    }

    console.log('👥 Testing Customer Payment Behavior...');
    try {
      const customerBehavior = await analyticsService.getCustomerPaymentBehavior(filters);
      console.log('✅ Customer Behavior (first 3):', JSON.stringify(customerBehavior.slice(0, 3), null, 2));
    } catch (error) {
      console.log('❌ Customer Behavior Error:', error);
    }

    console.log('💰 Testing Cash Flow Forecast...');
    try {
      const cashFlowForecast = await analyticsService.getCashFlowForecast(filters, 30);
      console.log('✅ Cash Flow Forecast (first 5 days):', JSON.stringify(cashFlowForecast.slice(0, 5), null, 2));
    } catch (error) {
      console.log('❌ Cash Flow Forecast Error:', error);
    }

    await orm.close();
    console.log('✅ Analytics testing completed successfully!');

  } catch (error) {
    console.error('❌ Analytics testing failed:', error);
    process.exit(1);
  }
}

// Run the test if this script is executed directly
if (require.main === module) {
  testAnalytics().catch(console.error);
}

export { testAnalytics };
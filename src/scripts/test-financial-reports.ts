import { MikroORM } from '@mikro-orm/core';
import { FinancialReportsService } from '../services/FinancialReportsService';
import mikroOrmConfig from '../config/mikro-orm.config';

async function testFinancialReports() {
  console.log('📊 Testing Financial Reports Service...');

  try {
    // Initialize MikroORM
    const orm = await MikroORM.init(mikroOrmConfig);
    const em = orm.em.fork();

    // Initialize reports service
    const reportsService = new FinancialReportsService(em);

    // Test filters
    const filters = {
      organizationId: 'test-org-analytics', // Use the same org from sample data
      startDate: new Date('2024-01-01'),
      endDate: new Date('2024-12-31')
    };

    console.log('📈 Testing Aged Receivables Report...');
    try {
      const agedReceivables = await reportsService.generateAgedReceivablesReport(filters);
      console.log('✅ Aged Receivables Report:');
      console.log(`   - Total customers with outstanding: ${agedReceivables.length}`);
      
      if (agedReceivables.length > 0) {
        const totalOutstanding = agedReceivables.reduce((sum, customer) => sum + customer.totalOutstanding, 0);
        console.log(`   - Total outstanding amount: $${totalOutstanding.toFixed(2)}`);
        console.log(`   - Top customer: ${agedReceivables[0].customerName} ($${agedReceivables[0].totalOutstanding.toFixed(2)})`);
      }
    } catch (error) {
      console.log('❌ Aged Receivables Error:', error);
    }

    console.log('💰 Testing Sales Analysis Report...');
    try {
      const salesAnalysis = await reportsService.generateSalesAnalysisReport(filters);
      console.log('✅ Sales Analysis Report:');
      console.log(`   - Total sales: $${salesAnalysis.totalSales.toFixed(2)}`);
      console.log(`   - Total invoices: ${salesAnalysis.totalInvoices}`);
      console.log(`   - Average invoice value: $${salesAnalysis.averageInvoiceValue.toFixed(2)}`);
      console.log(`   - Payment rate: ${salesAnalysis.paymentRate.toFixed(1)}%`);
      console.log(`   - Top customers: ${salesAnalysis.topCustomers.length}`);
      console.log(`   - Top products: ${salesAnalysis.topProducts.length}`);
    } catch (error) {
      console.log('❌ Sales Analysis Error:', error);
    }

    console.log('⏱️ Testing Collection Efficiency Report...');
    try {
      const collectionEfficiency = await reportsService.generateCollectionEfficiencyMetrics(filters);
      console.log('✅ Collection Efficiency Report:');
      console.log(`   - DSO (Days Sales Outstanding): ${collectionEfficiency.dso.toFixed(1)} days`);
      console.log(`   - Average collection time: ${collectionEfficiency.averageCollectionTime.toFixed(1)} days`);
      console.log(`   - Collection rate: ${collectionEfficiency.collectionRate.toFixed(1)}%`);
      console.log(`   - Aging trends periods: ${collectionEfficiency.agingTrends.length}`);
      console.log(`   - Collection performance periods: ${collectionEfficiency.collectionPerformance.length}`);
    } catch (error) {
      console.log('❌ Collection Efficiency Error:', error);
    }

    console.log('🔧 Testing Custom Report (grouped by customer)...');
    try {
      const customReport = await reportsService.generateCustomReport({
        ...filters,
        groupBy: 'customer',
        limit: 5
      });
      console.log('✅ Custom Report (Customer Grouping):');
      console.log(`   - Groups: ${customReport.length}`);
      
      if (customReport.length > 0) {
        console.log(`   - Top group: ${customReport[0].group} ($${customReport[0].totalAmount.toFixed(2)})`);
      }
    } catch (error) {
      console.log('❌ Custom Report Error:', error);
    }

    console.log('📄 Testing Report Export (CSV)...');
    try {
      const sampleData = [
        { customer: 'Test Company 1', amount: 1000, status: 'PAID' },
        { customer: 'Test Company 2', amount: 500, status: 'SENT' }
      ];
      
      const csvBuffer = await reportsService.exportReport(sampleData, { format: 'CSV' });
      console.log('✅ CSV Export:');
      console.log(`   - Buffer size: ${csvBuffer.length} bytes`);
      console.log(`   - Sample content: ${csvBuffer.toString().substring(0, 100)}...`);
    } catch (error) {
      console.log('❌ Export Error:', error);
    }

    console.log('📊 Testing Custom Report (monthly grouping)...');
    try {
      const monthlyReport = await reportsService.generateCustomReport({
        ...filters,
        groupBy: 'month',
        limit: 12
      });
      console.log('✅ Monthly Report:');
      console.log(`   - Months with data: ${monthlyReport.length}`);
      
      if (monthlyReport.length > 0) {
        console.log(`   - Top month: ${monthlyReport[0].group} ($${monthlyReport[0].totalAmount.toFixed(2)})`);
      }
    } catch (error) {
      console.log('❌ Monthly Report Error:', error);
    }

    await orm.close();
    console.log('✅ Financial reports testing completed successfully!');

  } catch (error) {
    console.error('❌ Financial reports testing failed:', error);
    process.exit(1);
  }
}

// Run the test if this script is executed directly
if (require.main === module) {
  testFinancialReports().catch(console.error);
}

export { testFinancialReports };
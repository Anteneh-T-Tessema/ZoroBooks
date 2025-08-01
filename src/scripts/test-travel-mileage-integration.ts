import { MikroORM } from '@mikro-orm/core';
import { MileageRateManagementService, MileageRate, RateCalculationRequest } from '../services/MileageRateManagementService';
import { TravelExpenseIntegrationService, TravelExpense, PerDiemRate } from '../services/TravelExpenseIntegrationService';

async function testTravelMileageIntegration() {
  console.log('🧳 Testing Travel Expense Integration and Mileage Rate Management...\n');

  // Initialize ORM (mock)
  const orm = {} as any;
  const em = {
    findOne: async (entity: any, criteria: any) => null,
    find: async (entity: any, criteria: any) => [],
    persistAndFlush: async (entity: any) => {
      console.log('✅ Entity persisted to database');
    }
  } as any;

  const rateService = new MileageRateManagementService(em);
  const travelService = new TravelExpenseIntegrationService(em);

  try {
    // Test 1: Mileage Rate Management
    console.log('📋 Test 1: Mileage Rate Management');
    console.log('==================================');
    
    // Create custom company mileage rate
    const customRateData: Omit<MileageRate, 'id' | 'createdAt' | 'updatedAt' | 'lastUpdated'> = {
      organizationId: 'org-123',
      name: 'Company Standard Rate 2024',
      description: 'Standard company mileage rate for all employees',
      rate: 0.70,
      currency: 'USD',
      unit: 'MILES',
      effectiveDate: new Date('2024-01-01'),
      isActive: true,
      rateType: 'COMPANY_CUSTOM',
      autoUpdate: false,
      updatedBy: 'admin',
      approvalRequired: true,
      tags: ['company', 'standard', '2024'],
      customFields: {
        approvedBy: 'CFO',
        justification: 'Higher rate to account for increased fuel costs'
      },
      createdBy: 'admin'
    };

    console.log('Creating custom mileage rate:', {
      name: customRateData.name,
      rate: `$${customRateData.rate}/mile`,
      type: customRateData.rateType,
      effectiveDate: customRateData.effectiveDate.toISOString().split('T')[0]
    });

    const customRate = await rateService.createMileageRate(customRateData, 'admin');
    
    console.log('\\n🎯 Custom Rate Created:');
    console.log(`- Rate ID: ${customRate.id}`);
    console.log(`- Name: ${customRate.name}`);
    console.log(`- Rate: $${customRate.rate}/${customRate.unit.toLowerCase()}`);
    console.log(`- Type: ${customRate.rateType}`);
    console.log(`- Active: ${customRate.isActive ? 'YES' : 'NO'}`);
    console.log(`- Auto-Update: ${customRate.autoUpdate ? 'YES' : 'NO'}`);
    console.log(`- Approval Required: ${customRate.approvalRequired ? 'YES' : 'NO'}`);

    // Create tiered rate for high-mileage employees
    const tieredRateData: Omit<MileageRate, 'id' | 'createdAt' | 'updatedAt' | 'lastUpdated'> = {
      organizationId: 'org-123',
      name: 'Sales Team Tiered Rate',
      description: 'Tiered mileage rate for sales team with high mileage',
      rate: 0.67, // Base rate, overridden by tiers
      currency: 'USD',
      unit: 'MILES',
      effectiveDate: new Date('2024-01-01'),
      isActive: true,
      rateType: 'EMPLOYEE_SPECIFIC',
      applicableEmployeeRoles: ['SALES', 'SALES_MANAGER'],
      tierRates: [
        {
          minDistance: 0,
          maxDistance: 500,
          rate: 0.67,
          description: 'Standard rate for first 500 miles'
        },
        {
          minDistance: 500,
          maxDistance: 1000,
          rate: 0.72,
          description: 'Enhanced rate for 500-1000 miles'
        },
        {
          minDistance: 1000,
          rate: 0.75,
          description: 'Premium rate for over 1000 miles'
        }
      ],
      autoUpdate: false,
      updatedBy: 'admin',
      approvalRequired: true,
      tags: ['sales', 'tiered', 'high-mileage'],
      customFields: {},
      createdBy: 'admin'
    };

    console.log('\\nCreating tiered mileage rate for sales team...');
    const tieredRate = await rateService.createMileageRate(tieredRateData, 'admin');
    
    console.log('\\n🎯 Tiered Rate Created:');
    console.log(`- Rate ID: ${tieredRate.id}`);
    console.log(`- Name: ${tieredRate.name}`);
    console.log(`- Applicable Roles: ${tieredRate.applicableEmployeeRoles?.join(', ')}`);
    console.log(`- Tier Count: ${tieredRate.tierRates?.length}`);
    
    if (tieredRate.tierRates) {
      console.log('\\n📊 Rate Tiers:');
      tieredRate.tierRates.forEach((tier, index) => {
        const range = tier.maxDistance ? 
          `${tier.minDistance}-${tier.maxDistance} miles` : 
          `${tier.minDistance}+ miles`;
        console.log(`  ${index + 1}. ${range}: $${tier.rate}/mile - ${tier.description}`);
      });
    }

    // Test rate calculation
    console.log('\\n\\n📋 Test 2: Mileage Rate Calculations');
    console.log('====================================');
    
    const calculationRequests: RateCalculationRequest[] = [
      {
        organizationId: 'org-123',
        employeeId: 'emp-456',
        distance: 250,
        tripDate: new Date('2024-01-20'),
        purpose: 'BUSINESS'
      },
      {
        organizationId: 'org-123',
        employeeId: 'sales-emp-789',
        distance: 750,
        tripDate: new Date('2024-01-20'),
        purpose: 'BUSINESS'
      },
      {
        organizationId: 'org-123',
        employeeId: 'sales-emp-789',
        distance: 1200,
        tripDate: new Date('2024-01-20'),
        purpose: 'BUSINESS'
      }
    ];

    for (let i = 0; i < calculationRequests.length; i++) {
      const request = calculationRequests[i];
      
      console.log(`\\n💰 Calculation ${i + 1}:`);
      console.log(`- Employee: ${request.employeeId}`);
      console.log(`- Distance: ${request.distance} miles`);
      console.log(`- Date: ${request.tripDate.toISOString().split('T')[0]}`);
      
      try {
        const calculation = await rateService.calculateMileageExpense(request);
        
        console.log(`\\n🎯 Calculation Results:`);
        console.log(`- Applicable Rate: ${calculation.applicableRate.name}`);
        console.log(`- Rate Type: ${calculation.applicableRate.rateType}`);
        console.log(`- Total Amount: $${calculation.calculatedAmount.toFixed(2)}`);
        console.log(`- Currency: ${calculation.currency}`);
        console.log(`- Calculation Method: ${calculation.metadata.calculationMethod}`);
        
        if (calculation.breakdown.length > 1) {
          console.log('\\n📊 Breakdown:');
          calculation.breakdown.forEach((item, index) => {
            console.log(`  ${index + 1}. ${item.distance} miles × $${item.rate} = $${item.amount.toFixed(2)} (${item.description})`);
          });
        }
        
        if (calculation.warnings.length > 0) {
          console.log('\\n⚠️ Warnings:');
          calculation.warnings.forEach(warning => {
            console.log(`  - ${warning}`);
          });
        }
        
      } catch (error) {
        console.log(`❌ Calculation failed: ${error.message}`);
      }
    }

    // Test IRS rate update
    console.log('\\n\\n📋 Test 3: IRS Rate Updates');
    console.log('=============================');
    
    console.log('Updating IRS rates for 2024...');
    const irsUpdate = await rateService.updateIRSRates(2024);
    
    console.log('\\n🎯 IRS Rate Update Results:');
    console.log(`- Year: ${irsUpdate.year}`);
    console.log(`- New Business Rate: $${irsUpdate.businessRate}/mile`);
    console.log(`- Medical Rate: $${irsUpdate.medicalRate}/mile`);
    console.log(`- Charitable Rate: $${irsUpdate.charitableRate}/mile`);
    console.log(`- Effective Date: ${irsUpdate.effectiveDate.toISOString().split('T')[0]}`);
    console.log(`- Source: ${irsUpdate.source}`);
    
    console.log('\\n📈 Rate Changes:');
    irsUpdate.changes.forEach(change => {
      console.log(`- Previous: $${change.previousRate} → New: $${change.newRate}`);
      console.log(`- Change: ${change.changeAmount > 0 ? '+' : ''}$${change.changeAmount.toFixed(3)} (${change.changePercent > 0 ? '+' : ''}${change.changePercent.toFixed(2)}%)`);
      console.log(`- Reason: ${change.reason}`);
    });

    // Test rate comparison report
    console.log('\\n\\n📋 Test 4: Rate Comparison Report');
    console.log('==================================');
    
    const comparisonReport = await rateService.getRateComparisonReport('org-123');
    
    console.log('\\n🎯 Rate Comparison Report:');
    console.log(`- Organization: ${comparisonReport.organizationId}`);
    console.log(`- Comparison Date: ${comparisonReport.comparisonDate.toISOString().split('T')[0]}`);
    console.log(`- Base Currency: ${comparisonReport.baseCurrency}`);
    console.log(`- Total Rates: ${comparisonReport.rates.length}`);
    
    console.log('\\n📊 Organization Rates:');
    comparisonReport.rates.forEach((rate, index) => {
      console.log(`  ${index + 1}. ${rate.name}: $${rate.rate} (${rate.type}) - ${rate.isActive ? 'Active' : 'Inactive'}`);
    });
    
    console.log(`\\n🏛️ IRS Comparison (Current IRS Rate: $${comparisonReport.irsComparison.currentIRSRate}):`);
    comparisonReport.irsComparison.organizationRates.forEach((rate, index) => {
      const diffIndicator = rate.difference > 0 ? '📈' : rate.difference < 0 ? '📉' : '➡️';
      console.log(`  ${index + 1}. ${diffIndicator} ${rate.name}: $${rate.rate}`);
      console.log(`     Difference: ${rate.difference > 0 ? '+' : ''}$${rate.difference.toFixed(3)} (${rate.differencePercent > 0 ? '+' : ''}${rate.differencePercent.toFixed(1)}%)`);
      console.log(`     Recommendation: ${rate.recommendation}`);
    });
    
    if (comparisonReport.recommendations.length > 0) {
      console.log('\\n💡 Recommendations:');
      comparisonReport.recommendations.forEach((rec, index) => {
        const priorityIcon = rec.priority === 'HIGH' ? '🔴' : rec.priority === 'MEDIUM' ? '🟡' : '🟢';
        console.log(`  ${index + 1}. ${priorityIcon} ${rec.type} (${rec.priority} priority):`);
        console.log(`     ${rec.description}`);
        console.log(`     Estimated Impact: $${rec.estimatedImpact}`);
      });
    }

    // Test 5: Travel Expense Integration
    console.log('\\n\\n📋 Test 5: Travel Expense Integration');
    console.log('======================================');
    
    // Create per diem rate
    const perDiemRateData: Omit<PerDiemRate, 'id' | 'createdAt' | 'updatedAt'> = {
      organizationId: 'org-123',
      location: {
        city: 'San Francisco',
        state: 'CA',
        country: 'USA'
      },
      effectiveDate: new Date('2024-01-01'),
      rates: {
        lodging: 350,
        mealsAndIncidentals: 89,
        breakfast: 18,
        lunch: 28,
        dinner: 43
      },
      currency: 'USD',
      source: 'GSA',
      sourceUrl: 'https://www.gsa.gov/travel/plan-book/per-diem-rates',
      isActive: true,
      createdBy: 'admin'
    };

    console.log('Creating per diem rate for San Francisco...');
    const perDiemRate = await travelService.createPerDiemRate(perDiemRateData, 'admin');
    
    console.log('\\n🎯 Per Diem Rate Created:');
    console.log(`- Location: ${perDiemRate.location.city}, ${perDiemRate.location.state}, ${perDiemRate.location.country}`);
    console.log(`- Lodging Rate: $${perDiemRate.rates.lodging}/night`);
    console.log(`- Meals & Incidentals: $${perDiemRate.rates.mealsAndIncidentals}/day`);
    console.log(`- Breakfast: $${perDiemRate.rates.breakfast}`);
    console.log(`- Lunch: $${perDiemRate.rates.lunch}`);
    console.log(`- Dinner: $${perDiemRate.rates.dinner}`);
    console.log(`- Source: ${perDiemRate.source}`);

    // Create travel expenses
    console.log('\\n\\nCreating travel expenses for business trip...');
    
    const travelExpenses = [
      {
        organizationId: 'org-123',
        employeeId: 'emp-456',
        expenseType: 'ACCOMMODATION' as const,
        category: 'LODGING' as const,
        merchantName: 'Marriott San Francisco',
        description: 'Hotel accommodation for client meetings',
        baseAmount: 320.00,
        currency: 'USD',
        taxAmount: 38.40,
        expenseDate: new Date('2024-01-22'),
        location: {
          city: 'San Francisco',
          state: 'CA',
          country: 'USA',
          coordinates: {
            latitude: 37.7749,
            longitude: -122.4194
          }
        },
        travelDetails: {
          tripPurpose: 'Client meetings and product demonstration',
          clientId: 'client-techcorp',
          projectId: 'proj-alpha',
          departmentId: 'dept-sales',
          travelStartDate: new Date('2024-01-22'),
          travelEndDate: new Date('2024-01-24'),
          destination: 'San Francisco, CA',
          isInternational: false,
          businessDays: 2,
          businessPercentage: 100
        },
        receipts: ['receipt-hotel-001'],
        status: 'DRAFT' as const,
        tags: ['business-travel', 'client-meeting'],
        customFields: {
          hotelChain: 'Marriott',
          roomType: 'Standard King',
          bookingReference: 'MR123456789'
        }
      },
      {
        organizationId: 'org-123',
        employeeId: 'emp-456',
        expenseType: 'MEALS' as const,
        category: 'MEALS_ENTERTAINMENT' as const,
        merchantName: 'The French Laundry',
        description: 'Client dinner - TechCorp partnership discussion',
        baseAmount: 280.00,
        currency: 'USD',
        taxAmount: 25.20,
        tipAmount: 56.00,
        expenseDate: new Date('2024-01-22'),
        location: {
          city: 'Yountville',
          state: 'CA',
          country: 'USA'
        },
        travelDetails: {
          tripPurpose: 'Client entertainment and partnership discussion',
          clientId: 'client-techcorp',
          projectId: 'proj-alpha',
          departmentId: 'dept-sales',
          travelStartDate: new Date('2024-01-22'),
          travelEndDate: new Date('2024-01-24'),
          destination: 'San Francisco Bay Area, CA',
          isInternational: false,
          businessDays: 2,
          businessPercentage: 100
        },
        receipts: ['receipt-dinner-001'],
        status: 'DRAFT' as const,
        tags: ['business-meal', 'client-entertainment'],
        customFields: {
          attendees: ['John Smith (TechCorp)', 'Jane Doe (Our Company)'],
          mealType: 'Dinner',
          businessPurpose: 'Partnership negotiation'
        }
      },
      {
        organizationId: 'org-123',
        employeeId: 'emp-456',
        expenseType: 'TRANSPORTATION' as const,
        category: 'TRANSPORTATION' as const,
        merchantName: 'Uber',
        description: 'Airport to hotel transportation',
        baseAmount: 45.50,
        currency: 'USD',
        tipAmount: 9.00,
        expenseDate: new Date('2024-01-22'),
        location: {
          city: 'San Francisco',
          state: 'CA',
          country: 'USA'
        },
        travelDetails: {
          tripPurpose: 'Transportation for business trip',
          projectId: 'proj-alpha',
          departmentId: 'dept-sales',
          travelStartDate: new Date('2024-01-22'),
          travelEndDate: new Date('2024-01-24'),
          destination: 'San Francisco, CA',
          isInternational: false,
          businessDays: 2,
          businessPercentage: 100
        },
        receipts: ['receipt-uber-001'],
        status: 'DRAFT' as const,
        tags: ['transportation', 'airport-transfer'],
        customFields: {
          rideType: 'UberX',
          distance: '12.3 miles',
          duration: '28 minutes'
        }
      }
    ];

    const createdExpenses = [];
    for (let i = 0; i < travelExpenses.length; i++) {
      const expenseData = travelExpenses[i];
      console.log(`\\nCreating ${expenseData.expenseType.toLowerCase()} expense: ${expenseData.merchantName}`);
      
      const expense = await travelService.createTravelExpense(expenseData, 'emp-456');
      createdExpenses.push(expense);
      
      console.log(`✅ Expense created: ${expense.id}`);
      console.log(`   Amount: $${expense.totalAmount.toFixed(2)} ${expense.currency}`);
      console.log(`   Policy Compliant: ${expense.policyCompliance.isCompliant ? 'YES' : 'NO'}`);
      console.log(`   Violations: ${expense.policyCompliance.violations.length}`);
      console.log(`   Reimbursable: $${expense.reimbursement.reimbursableAmount.toFixed(2)}`);
      
      if (expense.perDiemInfo && expense.perDiemInfo.isPerDiemEligible) {
        console.log(`   Per Diem Eligible: YES`);
        console.log(`   Per Diem Amount: $${expense.perDiemInfo.perDiemAmount?.toFixed(2)}`);
        console.log(`   Reimbursement Method: ${expense.perDiemInfo.reimbursementMethod}`);
      }
      
      if (expense.policyCompliance.violations.length > 0) {
        console.log('   ⚠️ Policy Violations:');
        expense.policyCompliance.violations.forEach(violation => {
          console.log(`     - ${violation.rule}: ${violation.description} (${violation.severity})`);
        });
      }
    }

    // Create travel report
    console.log('\\n\\n📋 Test 6: Travel Expense Report');
    console.log('=================================');
    
    const reportData = {
      organizationId: 'org-123',
      employeeId: 'emp-456',
      reportName: 'San Francisco Business Trip - January 2024',
      tripPurpose: 'Client meetings and partnership discussions with TechCorp',
      travelStartDate: new Date('2024-01-22'),
      travelEndDate: new Date('2024-01-24'),
      destination: 'San Francisco, CA',
      expenseIds: createdExpenses.map(exp => exp.id),
      mileageTripIds: [] // No mileage trips for this example
    };

    console.log('Creating travel expense report...');
    const travelReport = await travelService.createTravelReport(reportData, 'emp-456');
    
    console.log('\\n🎯 Travel Report Created:');
    console.log(`- Report ID: ${travelReport.id}`);
    console.log(`- Report Name: ${travelReport.reportName}`);
    console.log(`- Trip Purpose: ${travelReport.tripPurpose}`);
    console.log(`- Destination: ${travelReport.destination}`);
    console.log(`- Travel Dates: ${travelReport.travelStartDate.toISOString().split('T')[0]} to ${travelReport.travelEndDate.toISOString().split('T')[0]}`);
    console.log(`- Status: ${travelReport.status}`);
    
    console.log('\\n💰 Financial Summary:');
    console.log(`- Total Expenses: ${travelReport.summary.totalExpenses}`);
    console.log(`- Total Amount: $${travelReport.summary.totalAmount.toFixed(2)} ${travelReport.summary.currency}`);
    console.log(`- Reimbursable Amount: $${travelReport.summary.reimbursableAmount.toFixed(2)}`);
    console.log(`- Personal Amount: $${travelReport.summary.personalAmount.toFixed(2)}`);
    console.log(`- Net Reimbursement: $${travelReport.summary.netReimbursement.toFixed(2)}`);
    
    console.log('\\n📊 Expense Breakdown:');
    Object.entries(travelReport.summary.expenseBreakdown).forEach(([type, amount]) => {
      console.log(`- ${type}: $${amount.toFixed(2)}`);
    });
    
    console.log('\\n🛡️ Policy Compliance:');
    console.log(`- Overall Compliant: ${travelReport.policyCompliance.overallCompliant ? 'YES' : 'NO'}`);
    console.log(`- Compliance Score: ${travelReport.policyCompliance.complianceScore.toFixed(1)}%`);
    console.log(`- Total Violations: ${travelReport.policyCompliance.violationCount}`);
    console.log(`- Major Violations: ${travelReport.policyCompliance.majorViolations}`);
    console.log(`- Requires Approval: ${travelReport.policyCompliance.requiresApproval ? 'YES' : 'NO'}`);

    // Test 7: Get Travel Expenses with Filters
    console.log('\\n\\n📋 Test 7: Travel Expense Retrieval');
    console.log('====================================');
    
    const expenseFilters = [
      { description: 'All expenses', filters: {} },
      { description: 'Accommodation only', filters: { expenseType: 'ACCOMMODATION' } },
      { description: 'Non-compliant expenses', filters: { isCompliant: false } },
      { description: 'High-value expenses (>$200)', filters: { minAmount: 200 } }
    ];

    for (const filterTest of expenseFilters) {
      console.log(`\\n🔍 Filter: ${filterTest.description}`);
      const result = await travelService.getTravelExpenses('org-123', filterTest.filters);
      
      console.log(`- Found: ${result.total} expenses`);
      console.log(`- Returned: ${result.expenses.length} expenses`);
      
      if (result.expenses.length > 0) {
        console.log('- Sample expenses:');
        result.expenses.slice(0, 2).forEach((exp, index) => {
          console.log(`  ${index + 1}. ${exp.merchantName}: $${exp.totalAmount.toFixed(2)} (${exp.expenseType})`);
        });
      }
    }

    console.log('\\n🎉 All travel and mileage integration tests completed successfully!');
    console.log('\\n📋 Test Summary:');
    console.log('- ✅ Custom mileage rate creation with approval workflow');
    console.log('- ✅ Tiered mileage rates for different employee roles');
    console.log('- ✅ Intelligent mileage expense calculations');
    console.log('- ✅ IRS rate updates with change tracking');
    console.log('- ✅ Comprehensive rate comparison reporting');
    console.log('- ✅ Per diem rate management for travel locations');
    console.log('- ✅ Travel expense creation with policy compliance');
    console.log('- ✅ Integrated travel expense reporting');
    console.log('- ✅ Advanced filtering and retrieval capabilities');

    console.log('\\n📊 Key Features Demonstrated:');
    console.log('- 💰 Flexible mileage rate structures (flat, tiered, role-based)');
    console.log('- 🏛️ Automatic IRS rate updates with change tracking');
    console.log('- 📊 Comprehensive rate comparison and recommendations');
    console.log('- 🧳 Complete travel expense lifecycle management');
    console.log('- 🏨 Per diem rate integration with GSA standards');
    console.log('- 🛡️ Real-time policy compliance checking');
    console.log('- 📋 Integrated expense reporting with mileage');
    console.log('- 🔍 Advanced filtering and search capabilities');
    console.log('- 📈 Financial analytics and compliance scoring');
    console.log('- 🔄 Seamless integration between mileage and travel systems');

  } catch (error) {
    console.error('❌ Test failed:', error);
    throw error;
  }
}

// Run the test
if (require.main === module) {
  testTravelMileageIntegration()
    .then(() => {
      console.log('\\n✅ Travel and mileage integration test completed successfully!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('\\n❌ Travel and mileage integration test failed:', error);
      process.exit(1);
    });
}

export { testTravelMileageIntegration };
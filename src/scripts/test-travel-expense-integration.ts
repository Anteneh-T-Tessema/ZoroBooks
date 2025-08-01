import { TravelExpenseIntegrationService } from '../services/TravelExpenseIntegrationService';

// Mock EntityManager for testing
const mockEntityManager = {} as any;

async function testTravelExpenseIntegration() {
  console.log('✈️ Testing Travel Expense Integration System...\n');

  const service = new TravelExpenseIntegrationService(mockEntityManager);

  try {
    // Test 1: Create a travel trip
    console.log('1. Creating travel trip...');
    
    const businessTrip = await service.createTravelTrip({
      organizationId: 'org-123',
      employeeId: 'emp-456',
      tripName: 'Client Meeting - New York',
      purpose: 'Quarterly business review with key client',
      destination: {
        city: 'New York',
        state: 'NY',
        country: 'United States'
      },
      startDate: new Date('2024-07-15'),
      endDate: new Date('2024-07-17'),
      status: 'PLANNED',
      budget: {
        totalBudget: 2000,
        currency: 'USD',
        breakdown: {
          meals: 300,
          lodging: 800,
          transportation: 600,
          incidentals: 200,
          other: 100
        }
      },
      approvalStatus: 'PENDING'
    }, 'emp-456');

    console.log('✅ Business trip created:', {
      id: businessTrip.id,
      tripName: businessTrip.tripName,
      destination: `${businessTrip.destination.city}, ${businessTrip.destination.state}`,
      duration: `${businessTrip.startDate.toISOString().split('T')[0]} to ${businessTrip.endDate.toISOString().split('T')[0]}`,
      budget: businessTrip.budget?.totalBudget,
      perDiemRates: businessTrip.perDiemRates
    });

    // Test 2: Create various travel expenses
    console.log('\n2. Creating travel expenses...');

    // Hotel expense
    const hotelExpense = await service.createTravelExpense({
      organizationId: 'org-123',
      employeeId: 'emp-456',
      tripId: businessTrip.id,
      expenseType: 'LODGING',
      category: 'Hotel',
      description: 'Marriott Times Square - 2 nights',
      amount: 650,
      currency: 'USD',
      expenseDate: new Date('2024-07-15'),
      location: {
        city: 'New York',
        state: 'NY',
        country: 'United States'
      },
      vendor: {
        name: 'Marriott International',
        address: '1535 Broadway, New York, NY 10036',
        category: 'Hotel'
      },
      receiptInfo: {
        hasReceipt: true,
        receiptNumber: 'HTL-2024-001',
        receiptDate: new Date('2024-07-15')
      },
      businessJustification: {
        purpose: 'Client meeting accommodation',
        businessNeed: 'Required overnight stay for multi-day client engagement',
        clientInfo: {
          clientName: 'ABC Corporation',
          projectId: 'proj-abc-2024',
          dealValue: 500000
        }
      },
      approvalStatus: 'PENDING',
      policyCompliance: {
        isCompliant: true,
        approvalRequired: false,
        requiresJustification: false
      },
      metadata: {
        source: 'MANUAL',
        flags: ['HIGH_VALUE']
      },
      createdBy: 'emp-456'
    }, 'emp-456');

    console.log('✅ Hotel expense created:', {
      id: hotelExpense.id,
      type: hotelExpense.expenseType,
      amount: hotelExpense.amount,
      isCompliant: hotelExpense.policyCompliance.isCompliant,
      violations: hotelExpense.policyCompliance.violations?.length || 0,
      perDiem: hotelExpense.perDiemInfo
    });

    // Restaurant meal expense
    const mealExpense = await service.createTravelExpense({
      organizationId: 'org-123',
      employeeId: 'emp-456',
      tripId: businessTrip.id,
      expenseType: 'MEALS',
      category: 'Restaurant',
      subcategory: 'Dinner',
      description: 'Client dinner at The Capital Grille',
      amount: 185,
      currency: 'USD',
      expenseDate: new Date('2024-07-15'),
      location: {
        city: 'New York',
        state: 'NY',
        country: 'United States'
      },
      vendor: {
        name: 'The Capital Grille',
        address: '120 Broadway, New York, NY 10271',
        category: 'Restaurant'
      },
      receiptInfo: {
        hasReceipt: true,
        receiptNumber: 'REST-2024-002',
        receiptDate: new Date('2024-07-15')
      },
      businessJustification: {
        purpose: 'Client entertainment',
        businessNeed: 'Relationship building dinner with key decision makers',
        attendees: ['John Smith - ABC Corp', 'Jane Doe - ABC Corp'],
        clientInfo: {
          clientName: 'ABC Corporation',
          projectId: 'proj-abc-2024',
          dealValue: 500000
        }
      },
      approvalStatus: 'PENDING',
      policyCompliance: {
        isCompliant: true,
        approvalRequired: false,
        requiresJustification: false
      },
      metadata: {
        source: 'RECEIPT_SCAN',
        confidence: 0.95,
        flags: ['CLIENT_ENTERTAINMENT']
      },
      createdBy: 'emp-456'
    }, 'emp-456');

    console.log('✅ Meal expense created:', {
      id: mealExpense.id,
      type: mealExpense.expenseType,
      amount: mealExpense.amount,
      isCompliant: mealExpense.policyCompliance.isCompliant,
      violations: mealExpense.policyCompliance.violations?.length || 0,
      perDiem: mealExpense.perDiemInfo
    });

    // Flight expense
    const flightExpense = await service.createTravelExpense({
      organizationId: 'org-123',
      employeeId: 'emp-456',
      tripId: businessTrip.id,
      expenseType: 'TRANSPORTATION',
      category: 'Flight',
      subcategory: 'Domestic',
      description: 'Round-trip flight LAX to JFK',
      amount: 485,
      currency: 'USD',
      expenseDate: new Date('2024-07-15'),
      location: {
        city: 'New York',
        state: 'NY',
        country: 'United States'
      },
      vendor: {
        name: 'Delta Air Lines',
        category: 'Airline'
      },
      receiptInfo: {
        hasReceipt: true,
        receiptNumber: 'DL-2024-003',
        receiptDate: new Date('2024-07-15')
      },
      businessJustification: {
        purpose: 'Business travel transportation',
        businessNeed: 'Required travel to client location for in-person meetings'
      },
      approvalStatus: 'PENDING',
      policyCompliance: {
        isCompliant: true,
        approvalRequired: false,
        requiresJustification: false
      },
      metadata: {
        source: 'INTEGRATION',
        confidence: 1.0
      },
      createdBy: 'emp-456'
    }, 'emp-456');

    console.log('✅ Flight expense created:', {
      id: flightExpense.id,
      type: flightExpense.expenseType,
      amount: flightExpense.amount,
      isCompliant: flightExpense.policyCompliance.isCompliant,
      violations: flightExpense.policyCompliance.violations?.length || 0
    });

    // Test 3: Test expense categorization
    console.log('\n3. Testing expense categorization...');

    const categorizationTests = [
      {
        description: 'Starbucks coffee and pastry',
        amount: 12.50,
        vendor: 'Starbucks',
        location: 'New York, NY'
      },
      {
        description: 'Uber ride to airport',
        amount: 45.00,
        vendor: 'Uber Technologies',
        location: 'New York, NY'
      },
      {
        description: 'Hilton Garden Inn overnight stay',
        amount: 189.00,
        vendor: 'Hilton',
        location: 'Chicago, IL'
      },
      {
        description: 'Parking garage downtown',
        amount: 25.00,
        vendor: 'ParkWhiz',
        location: 'San Francisco, CA'
      }
    ];

    for (const test of categorizationTests) {
      const result = await service.categorizeTravelExpense(test);
      console.log(`✅ Categorized "${test.description}":`, {
        expenseType: result.expenseType,
        category: result.category,
        subcategory: result.subcategory,
        confidence: result.confidence,
        suggestions: result.suggestions?.length || 0
      });
    }

    // Test 4: Test per diem calculations
    console.log('\n4. Testing per diem calculations...');

    const perDiemTests = [
      {
        organizationId: 'org-123',
        expenseType: 'MEALS' as const,
        amount: 45,
        location: { city: 'New York', state: 'NY', country: 'United States' }
      },
      {
        organizationId: 'org-123',
        expenseType: 'LODGING' as const,
        amount: 250,
        location: { city: 'New York', state: 'NY', country: 'United States' }
      },
      {
        organizationId: 'org-123',
        expenseType: 'MEALS' as const,
        amount: 35,
        location: { city: 'Denver', country: 'United States' }
      }
    ];

    for (const test of perDiemTests) {
      const result = await service.calculatePerDiem(test);
      if (result) {
        console.log(`✅ Per diem for ${test.expenseType} in ${test.location.city}:`, {
          perDiemRate: result.perDiemRate,
          actualAmount: result.actualAmount,
          reimbursableAmount: result.reimbursableAmount,
          savings: (result.perDiemAmount || 0) - (result.actualAmount || 0)
        });
      } else {
        console.log(`ℹ️ No per diem rates available for ${test.expenseType} in ${test.location.city}`);
      }
    }

    // Test 5: Test policy compliance checking
    console.log('\n5. Testing policy compliance...');

    const complianceTests = [
      {
        organizationId: 'org-123',
        expenseType: 'MEALS' as const,
        amount: 150, // Over daily limit
        receiptInfo: { hasReceipt: false }
      },
      {
        organizationId: 'org-123',
        expenseType: 'LODGING' as const,
        amount: 450, // Over nightly limit
        receiptInfo: { hasReceipt: true }
      },
      {
        organizationId: 'org-123',
        expenseType: 'INCIDENTALS' as const,
        amount: 75, // Over daily limit
        receiptInfo: { hasReceipt: true }
      },
      {
        organizationId: 'org-123',
        expenseType: 'MEALS' as const,
        amount: 45, // Within limits
        receiptInfo: { hasReceipt: true }
      }
    ];

    for (const test of complianceTests) {
      const result = await service.checkPolicyCompliance(test);
      console.log(`✅ Policy check for ${test.expenseType} ($${test.amount}):`, {
        isCompliant: result.isCompliant,
        violations: result.violations?.length || 0,
        approvalRequired: result.approvalRequired,
        requiresJustification: result.requiresJustification,
        topViolation: result.violations?.[0]?.rule
      });
    }

    // Test 6: Get travel expenses with filters
    console.log('\n6. Testing expense filtering...');

    const allExpenses = await service.getTravelExpenses('org-123');
    console.log('✅ All expenses:', allExpenses.length);

    const tripExpenses = await service.getTravelExpenses('org-123', { tripId: businessTrip.id });
    console.log('✅ Trip expenses:', tripExpenses.length);

    const mealExpenses = await service.getTravelExpenses('org-123', { expenseType: 'MEALS' });
    console.log('✅ Meal expenses:', mealExpenses.length);

    const nonCompliantExpenses = await service.getTravelExpenses('org-123', { isCompliant: false });
    console.log('✅ Non-compliant expenses:', nonCompliantExpenses.length);

    // Test 7: Generate travel analytics
    console.log('\n7. Generating travel analytics...');

    const startDate = new Date('2024-01-01');
    const endDate = new Date('2024-12-31');
    const analytics = await service.generateTravelAnalytics('org-123', startDate, endDate);

    console.log('✅ Travel analytics generated:', {
      period: `${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}`,
      totalExpenses: analytics.summary.totalExpenses,
      totalAmount: analytics.summary.totalAmount,
      averageExpenseAmount: analytics.summary.averageExpenseAmount,
      topCategories: analytics.summary.topExpenseCategories.slice(0, 3).map(c => ({
        category: c.category,
        amount: c.amount,
        percentage: c.percentage.toFixed(1) + '%'
      })),
      topDestinations: analytics.summary.topDestinations.slice(0, 3).map(d => ({
        location: d.location,
        tripCount: d.tripCount,
        totalAmount: d.totalAmount
      })),
      complianceRate: analytics.compliance.overallComplianceRate.toFixed(1) + '%',
      violationTypes: analytics.compliance.violationsByType.length,
      perDiemSavings: analytics.compliance.perDiemUtilization.totalSavings,
      potentialSavings: analytics.costOptimization.potentialSavings,
      recommendations: analytics.costOptimization.recommendations.length
    });

    // Test 8: Test trip management
    console.log('\n8. Testing trip management...');

    const allTrips = await service.getTravelTrips('org-123');
    console.log('✅ All trips:', allTrips.length);

    const employeeTrips = await service.getTravelTrips('org-123', { employeeId: 'emp-456' });
    console.log('✅ Employee trips:', employeeTrips.length);

    const plannedTrips = await service.getTravelTrips('org-123', { status: 'PLANNED' });
    console.log('✅ Planned trips:', plannedTrips.length);

    // Display trip details with updated expenses
    const updatedTrip = allTrips.find(t => t.id === businessTrip.id);
    if (updatedTrip) {
      console.log('✅ Updated trip details:', {
        id: updatedTrip.id,
        name: updatedTrip.tripName,
        expenseCount: updatedTrip.expenses.length,
        actualExpenses: updatedTrip.actualExpenses,
        budgetVariance: updatedTrip.budget && updatedTrip.actualExpenses ? 
          updatedTrip.actualExpenses.totalAmount - updatedTrip.budget.totalBudget : 'N/A'
      });
    }

    console.log('\n🎉 All travel expense integration tests completed successfully!');

    // Summary statistics
    console.log('\n📊 Test Summary:');
    console.log(`- Created ${allTrips.length} travel trip(s)`);
    console.log(`- Created ${allExpenses.length} travel expense(s)`);
    console.log(`- Tested ${categorizationTests.length} expense categorizations`);
    console.log(`- Tested ${perDiemTests.length} per diem calculations`);
    console.log(`- Tested ${complianceTests.length} policy compliance checks`);
    console.log(`- Generated comprehensive travel analytics`);
    console.log(`- Total test expenses: $${allExpenses.reduce((sum, e) => sum + e.amount, 0)}`);
    console.log(`- Compliance rate: ${((allExpenses.filter(e => e.policyCompliance.isCompliant).length / allExpenses.length) * 100).toFixed(1)}%`);

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Stack trace:', error.stack);
  }
}

// Run the test
if (require.main === module) {
  testTravelExpenseIntegration().catch(console.error);
}

export { testTravelExpenseIntegration };
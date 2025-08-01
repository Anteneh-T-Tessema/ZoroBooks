import { MileageRateManagementService, RateCalculationRequest, RateUpdateRequest, BulkRateUpdateRequest } from '../services/MileageRateManagementService';

// Mock EntityManager for testing
const mockEntityManager = {} as any;

async function testMileageRateManagement() {
  console.log('🚗 Testing Mileage Rate Management System...\n');

  const service = new MileageRateManagementService(mockEntityManager);

  try {
    // Test 1: Create custom mileage rates
    console.log('1. Creating custom mileage rates...');
    
    const executiveRate = await service.createMileageRate({
      organizationId: 'org-123',
      name: 'Executive Rate',
      description: 'Higher rate for executive travel',
      rate: 0.75,
      currency: 'USD',
      unit: 'MILES',
      effectiveDate: new Date('2024-01-01'),
      isActive: true,
      rateType: 'EMPLOYEE_SPECIFIC',
      applicabilityRules: {
        employeeRoles: ['EXECUTIVE', 'VP', 'DIRECTOR'],
        minimumDistance: 50
      },
      rateStructure: {
        baseRate: 0.75,
        weekendMultiplier: 1.2,
        holidayMultiplier: 1.3
      },
      complianceInfo: {
        source: 'Company Policy 2024',
        approvedBy: 'CFO',
        complianceNotes: 'Approved for executive level positions'
      },
      metadata: {
        autoUpdate: false
      },
      createdBy: 'admin',
      lastModifiedBy: 'admin'
    }, 'admin');

    console.log('✅ Executive rate created:', {
      id: executiveRate.id,
      name: executiveRate.name,
      rate: executiveRate.rate,
      rateType: executiveRate.rateType
    });

    const projectRate = await service.createMileageRate({
      organizationId: 'org-123',
      name: 'Project Alpha Rate',
      description: 'Special rate for Project Alpha',
      rate: 0.70,
      currency: 'USD',
      unit: 'MILES',
      effectiveDate: new Date('2024-01-01'),
      expiryDate: new Date('2024-12-31'),
      isActive: true,
      rateType: 'PROJECT_SPECIFIC',
      applicabilityRules: {
        projects: ['project-alpha'],
        businessPurposes: ['CLIENT_VISIT', 'SITE_INSPECTION']
      },
      rateStructure: {
        baseRate: 0.70,
        tieredRates: [
          {
            fromMiles: 0,
            toMiles: 100,
            rate: 0.70,
            description: 'First 100 miles'
          },
          {
            fromMiles: 100,
            toMiles: 300,
            rate: 0.65,
            description: '100-300 miles'
          },
          {
            fromMiles: 300,
            rate: 0.60,
            description: 'Over 300 miles'
          }
        ]
      },
      complianceInfo: {
        source: 'Project Alpha Contract',
        approvedBy: 'Project Manager'
      },
      metadata: {
        autoUpdate: false
      },
      createdBy: 'admin',
      lastModifiedBy: 'admin'
    }, 'admin');

    console.log('✅ Project rate created:', {
      id: projectRate.id,
      name: projectRate.name,
      rate: projectRate.rate,
      rateType: projectRate.rateType,
      tieredRates: projectRate.rateStructure.tieredRates?.length
    });

    // Test 2: Calculate mileage rates for different scenarios
    console.log('\n2. Testing mileage rate calculations...');

    // Standard business trip
    const standardTrip: RateCalculationRequest = {
      organizationId: 'org-123',
      employeeId: 'emp-456',
      distance: 150,
      unit: 'MILES',
      tripDate: new Date('2024-06-15'),
      purpose: 'Client meeting',
      isWeekend: false,
      isHoliday: false,
      isOvertime: false
    };

    const standardResult = await service.calculateMileageRate(standardTrip);
    console.log('✅ Standard trip calculation:', {
      distance: standardTrip.distance,
      rate: standardResult.applicableRate.name,
      amount: standardResult.calculatedAmount,
      breakdown: standardResult.breakdown
    });

    // Executive weekend trip
    const executiveTrip: RateCalculationRequest = {
      organizationId: 'org-123',
      employeeId: 'emp-exec',
      distance: 200,
      unit: 'MILES',
      tripDate: new Date('2024-06-15'),
      purpose: 'Board meeting',
      isWeekend: true,
      isHoliday: false,
      isOvertime: false
    };

    const executiveResult = await service.calculateMileageRate(executiveTrip);
    console.log('✅ Executive weekend trip calculation:', {
      distance: executiveTrip.distance,
      rate: executiveResult.applicableRate.name,
      amount: executiveResult.calculatedAmount,
      multipliers: executiveResult.breakdown.multipliers,
      warnings: executiveResult.warnings
    });

    // Project-specific tiered trip
    const projectTrip: RateCalculationRequest = {
      organizationId: 'org-123',
      employeeId: 'emp-789',
      distance: 250,
      unit: 'MILES',
      tripDate: new Date('2024-06-15'),
      purpose: 'Site inspection',
      projectId: 'project-alpha',
      isWeekend: false,
      isHoliday: false,
      isOvertime: false
    };

    const projectResult = await service.calculateMileageRate(projectTrip);
    console.log('✅ Project tiered trip calculation:', {
      distance: projectTrip.distance,
      rate: projectResult.applicableRate.name,
      amount: projectResult.calculatedAmount,
      tieredAmounts: projectResult.breakdown.tieredAmounts,
      alternativeRates: projectResult.alternativeRates?.length
    });

    // Test 3: Update mileage rate
    console.log('\n3. Testing rate updates...');

    const updateRequest: RateUpdateRequest = {
      rateId: executiveRate.id,
      updates: {
        rate: 0.80,
        description: 'Updated executive rate for inflation adjustment',
        rateStructure: {
          baseRate: 0.80,
          weekendMultiplier: 1.25,
          holidayMultiplier: 1.35
        }
      },
      reason: 'Annual inflation adjustment',
      effectiveDate: new Date('2024-07-01'),
      impactAssessment: {
        affectedEmployees: 25,
        estimatedCostChange: 5000,
        communicationPlan: 'Email notification to all executives'
      }
    };

    const updatedRate = await service.updateMileageRate(updateRequest, 'admin', 'org-123');
    console.log('✅ Rate updated:', {
      id: updatedRate.id,
      oldRate: 0.75,
      newRate: updatedRate.rate,
      reason: updateRequest.reason,
      effectiveDate: updatedRate.effectiveDate
    });

    // Test 4: Bulk rate update
    console.log('\n4. Testing bulk rate updates...');

    const bulkUpdateRequest: BulkRateUpdateRequest = {
      organizationId: 'org-123',
      updateType: 'IRS_ANNUAL_UPDATE',
      effectiveDate: new Date('2024-01-01'),
      updates: [
        {
          rateType: 'IRS_STANDARD',
          newRate: 0.67,
          reason: '2024 IRS standard rate update'
        },
        {
          rateType: 'COMPANY_CUSTOM',
          newRate: 0.65,
          reason: 'Align with IRS rate'
        }
      ],
      notificationSettings: {
        notifyEmployees: true,
        notifyManagers: true,
        notifyFinance: true,
        customMessage: 'Mileage rates updated for 2024'
      }
    };

    const bulkResult = await service.bulkUpdateRates(bulkUpdateRequest, 'admin');
    console.log('✅ Bulk update completed:', {
      successful: bulkResult.successful.length,
      failed: bulkResult.failed.length,
      totalCostImpact: bulkResult.summary.estimatedCostImpact,
      updates: bulkResult.successful
    });

    // Test 5: Rate comparison analysis
    console.log('\n5. Testing rate comparison analysis...');

    const analysis = await service.getRateComparisonAnalysis('org-123');
    console.log('✅ Rate comparison analysis:', {
      currentRatesCount: analysis.currentRates.length,
      irsStandardRate: analysis.industryBenchmarks.irsStandardRate,
      industryAverage: analysis.industryBenchmarks.industryAverage,
      currentAnnualCost: analysis.costImpactAnalysis.currentAnnualCost,
      potentialSavings: analysis.costImpactAnalysis.potentialSavings,
      riskAssessment: analysis.costImpactAnalysis.riskAssessment,
      recommendationsCount: analysis.recommendations.length,
      topRecommendation: analysis.recommendations[0]
    });

    // Test 6: Rate audit report
    console.log('\n6. Testing rate audit report...');

    const startDate = new Date('2024-01-01');
    const endDate = new Date('2024-06-30');
    const auditReport = await service.getRateAuditReport('org-123', startDate, endDate);
    
    console.log('✅ Rate audit report:', {
      reportPeriod: `${startDate.toISOString().split('T')[0]} to ${endDate.toISOString().split('T')[0]}`,
      rateChanges: auditReport.rateChanges.length,
      complianceScore: auditReport.complianceStatus.complianceScore,
      irsCompliant: auditReport.complianceStatus.irsCompliant,
      outOfDateRates: auditReport.complianceStatus.outOfDateRates,
      totalTrips: auditReport.usageStatistics.totalTrips,
      totalReimbursements: auditReport.usageStatistics.totalReimbursements,
      anomalies: auditReport.anomalies.length,
      topAnomaly: auditReport.anomalies[0]
    });

    // Test 7: Get filtered rates
    console.log('\n7. Testing rate filtering...');

    const activeRates = await service.getMileageRates('org-123', { isActive: true });
    console.log('✅ Active rates:', activeRates.length);

    const irsRates = await service.getMileageRates('org-123', { rateType: 'IRS_STANDARD' });
    console.log('✅ IRS rates:', irsRates.length);

    const effectiveRates = await service.getMileageRates('org-123', { 
      effectiveDate: new Date('2024-06-01'),
      includeExpired: false 
    });
    console.log('✅ Currently effective rates:', effectiveRates.length);

    console.log('\n🎉 All mileage rate management tests completed successfully!');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Stack trace:', error.stack);
  }
}

// Run the test
if (require.main === module) {
  testMileageRateManagement().catch(console.error);
}

export { testMileageRateManagement };
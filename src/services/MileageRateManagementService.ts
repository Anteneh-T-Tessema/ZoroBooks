import { EntityManager } from '@mikro-orm/core';
import { AuditLogService } from './AuditLogService';

export interface MileageRate {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  rate: number;
  currency: string;
  unit: 'MILES' | 'KILOMETERS';
  effectiveDate: Date;
  expiryDate?: Date;
  isActive: boolean;
  rateType: 'IRS_STANDARD' | 'COMPANY_CUSTOM' | 'VEHICLE_SPECIFIC' | 'EMPLOYEE_SPECIFIC' | 'REGION_SPECIFIC' | 'PROJECT_SPECIFIC';
  applicabilityRules: {
    vehicleTypes?: string[];
    employeeRoles?: string[];
    departments?: string[];
    regions?: string[];
    projects?: string[];
    businessPurposes?: string[];
    minimumDistance?: number;
    maximumDistance?: number;
  };
  rateStructure: {
    baseRate: number;
    tieredRates?: Array<{
      fromMiles: number;
      toMiles?: number;
      rate: number;
      description: string;
    }>;
    weekendMultiplier?: number;
    holidayMultiplier?: number;
    overtimeMultiplier?: number;
  };
  complianceInfo: {
    source?: string;
    lastReviewDate?: Date;
    nextReviewDate?: Date;
    approvedBy?: string;
    complianceNotes?: string;
    taxImplications?: string;
  };
  metadata: {
    autoUpdate?: boolean;
    updateSource?: string;
    lastUpdated?: Date;
    changeReason?: string;
    impactedEmployees?: number;
    estimatedCostImpact?: number;
  };
  createdBy: string;
  lastModifiedBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RateCalculationRequest {
  organizationId: string;
  employeeId: string;
  vehicleId?: string;
  distance: number;
  unit: 'MILES' | 'KILOMETERS';
  tripDate: Date;
  purpose: string;
  projectId?: string;
  departmentId?: string;
  region?: string;
  isWeekend?: boolean;
  isHoliday?: boolean;
  isOvertime?: boolean;
  customCriteria?: Record<string, any>;
}

export interface RateCalculationResult {
  applicableRate: MileageRate;
  calculatedAmount: number;
  breakdown: {
    baseAmount: number;
    tieredAmounts?: Array<{
      tier: string;
      miles: number;
      rate: number;
      amount: number;
    }>;
    multipliers?: Array<{
      type: string;
      multiplier: number;
      amount: number;
    }>;
    totalAmount: number;
  };
  alternativeRates?: Array<{
    rate: MileageRate;
    amount: number;
    reason: string;
  }>;
  warnings?: string[];
  complianceNotes?: string[];
}

export interface RateUpdateRequest {
  rateId: string;
  updates: Partial<Omit<MileageRate, 'id' | 'organizationId' | 'createdBy' | 'createdAt'>>;
  effectiveDate?: Date;
  reason: string;
  impactAssessment?: {
    affectedEmployees: number;
    estimatedCostChange: number;
    communicationPlan: string;
  };
}

export interface BulkRateUpdateRequest {
  organizationId: string;
  updateType: 'IRS_ANNUAL_UPDATE' | 'COMPANY_POLICY_CHANGE' | 'INFLATION_ADJUSTMENT' | 'CUSTOM';
  effectiveDate: Date;
  updates: Array<{
    rateId?: string;
    rateType?: string;
    newRate: number;
    reason: string;
  }>;
  globalMultiplier?: number;
  notificationSettings: {
    notifyEmployees: boolean;
    notifyManagers: boolean;
    notifyFinance: boolean;
    customMessage?: string;
  };
}

export interface RateComparisonAnalysis {
  organizationId: string;
  analysisDate: Date;
  currentRates: MileageRate[];
  industryBenchmarks: {
    irsStandardRate: number;
    industryAverage: number;
    regionAverage: number;
    competitorRates: Array<{
      company: string;
      rate: number;
      source: string;
    }>;
  };
  costImpactAnalysis: {
    currentAnnualCost: number;
    projectedCostWithIRS: number;
    projectedCostWithIndustryAvg: number;
    potentialSavings: number;
    riskAssessment: 'LOW' | 'MEDIUM' | 'HIGH';
  };
  recommendations: Array<{
    type: 'RATE_ADJUSTMENT' | 'POLICY_CHANGE' | 'COMPLIANCE_UPDATE' | 'COST_OPTIMIZATION';
    priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
    description: string;
    estimatedImpact: number;
    implementationEffort: 'LOW' | 'MEDIUM' | 'HIGH';
    timeline: string;
  }>;
}

export interface RateAuditReport {
  organizationId: string;
  reportPeriod: {
    startDate: Date;
    endDate: Date;
  };
  rateChanges: Array<{
    rateId: string;
    rateName: string;
    changeDate: Date;
    oldRate: number;
    newRate: number;
    changePercentage: number;
    changedBy: string;
    reason: string;
    impactedTrips: number;
    costImpact: number;
  }>;
  complianceStatus: {
    irsCompliant: boolean;
    lastIRSUpdate: Date;
    nextRequiredReview: Date;
    outOfDateRates: number;
    complianceScore: number;
  };
  usageStatistics: {
    totalTrips: number;
    totalMileage: number;
    totalReimbursements: number;
    averageRateUsed: number;
    mostUsedRate: string;
    leastUsedRate: string;
  };
  anomalies: Array<{
    type: 'UNUSUAL_RATE' | 'HIGH_VARIANCE' | 'POLICY_VIOLATION' | 'CALCULATION_ERROR';
    description: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
    affectedRecords: number;
    recommendedAction: string;
  }>;
}

export class MileageRateManagementService {
  private auditLogService: AuditLogService;
  private mileageRates: Map<string, MileageRate[]> = new Map();
  private rateHistory: Map<string, Array<MileageRate & { changeReason: string; changedBy: string }>> = new Map();

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.initializeDefaultRates();
  }

  async createMileageRate(
    rateData: Omit<MileageRate, 'id' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<MileageRate> {
    try {
      // Validate rate data
      await this.validateRateData(rateData);

      // Check for conflicts with existing rates
      await this.checkRateConflicts(rateData);

      // Create new rate
      const rate: MileageRate = {
        ...rateData,
        id: this.generateId(),
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Store rate
      const orgRates = this.mileageRates.get(rate.organizationId) || [];
      orgRates.push(rate);
      this.mileageRates.set(rate.organizationId, orgRates);

      // Add to history
      const history = this.rateHistory.get(rate.organizationId) || [];
      history.push({
        ...rate,
        changeReason: 'Rate created',
        changedBy: createdBy
      });
      this.rateHistory.set(rate.organizationId, history);

      // Log rate creation
      await this.auditLogService.logAction({
        organizationId: rate.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'MILEAGE_RATE_CREATED',
        resource: 'MILEAGE_RATE',
        resourceId: rate.id,
        details: {
          rateName: rate.name,
          rateType: rate.rateType,
          rate: rate.rate,
          currency: rate.currency,
          effectiveDate: rate.effectiveDate,
          applicabilityRules: rate.applicabilityRules
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'MILEAGE_RATE_MANAGEMENT',
        success: true
      });

      return rate;

    } catch (error) {
      // Log rate creation failure
      await this.auditLogService.logAction({
        organizationId: rateData.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'MILEAGE_RATE_CREATE_FAILED',
        resource: 'MILEAGE_RATE',
        resourceId: 'unknown',
        details: {
          error: (error as Error).message,
          rateName: rateData.name,
          rateType: rateData.rateType
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'MILEAGE_RATE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async updateMileageRate(
    request: RateUpdateRequest,
    updatedBy: string,
    organizationId: string
  ): Promise<MileageRate> {
    try {
      // Find existing rate
      const orgRates = this.mileageRates.get(organizationId) || [];
      const rateIndex = orgRates.findIndex(r => r.id === request.rateId);
      
      if (rateIndex === -1) {
        throw new Error('Mileage rate not found');
      }

      const existingRate = orgRates[rateIndex];
      
      // Validate update data
      if (request.updates.rate !== undefined) {
        await this.validateRateValue(request.updates.rate, request.updates.currency || existingRate.currency);
      }

      // Create updated rate
      const updatedRate: MileageRate = {
        ...existingRate,
        ...request.updates,
        lastModifiedBy: updatedBy,
        updatedAt: new Date()
      };

      // Update effective date if provided
      if (request.effectiveDate) {
        updatedRate.effectiveDate = request.effectiveDate;
      }

      // Update metadata
      updatedRate.metadata = {
        ...updatedRate.metadata,
        lastUpdated: new Date(),
        changeReason: request.reason,
        impactedEmployees: request.impactAssessment?.affectedEmployees,
        estimatedCostImpact: request.impactAssessment?.estimatedCostChange
      };

      // Store updated rate
      orgRates[rateIndex] = updatedRate;
      this.mileageRates.set(organizationId, orgRates);

      // Add to history
      const history = this.rateHistory.get(organizationId) || [];
      history.push({
        ...updatedRate,
        changeReason: request.reason,
        changedBy: updatedBy
      });
      this.rateHistory.set(organizationId, history);

      return updatedRate;

    } catch (error) {
      throw error;
    }
  }

  async calculateMileageRate(
    request: RateCalculationRequest
  ): Promise<RateCalculationResult> {
    try {
      // Find applicable rates
      const applicableRates = await this.findApplicableRates(request);
      
      if (applicableRates.length === 0) {
        throw new Error('No applicable mileage rate found for the given criteria');
      }

      // Select the most specific rate (highest priority)
      const selectedRate = this.selectBestRate(applicableRates, request);
      
      // Calculate amount based on rate structure
      const calculation = await this.calculateAmount(selectedRate, request);
      
      // Find alternative rates for comparison
      const alternativeRates = applicableRates
        .filter(r => r.id !== selectedRate.id)
        .slice(0, 3)
        .map(rate => ({
          rate,
          amount: this.calculateSimpleAmount(rate, request.distance),
          reason: this.getRateSelectionReason(rate, request)
        }));

      // Generate warnings and compliance notes
      const warnings = this.generateWarnings(selectedRate, request, calculation);
      const complianceNotes = this.generateComplianceNotes(selectedRate, request);

      const result: RateCalculationResult = {
        applicableRate: selectedRate,
        calculatedAmount: calculation.totalAmount,
        breakdown: calculation,
        alternativeRates,
        warnings,
        complianceNotes
      };

      return result;

    } catch (error) {
      throw error;
    }
  }

  async bulkUpdateRates(
    request: BulkRateUpdateRequest,
    updatedBy: string
  ): Promise<{
    successful: Array<{ rateId: string; oldRate: number; newRate: number }>;
    failed: Array<{ rateId: string; error: string }>;
    summary: {
      totalUpdated: number;
      totalFailed: number;
      estimatedCostImpact: number;
    };
  }> {
    const successful = [];
    const failed = [];
    let totalCostImpact = 0;

    try {
      const orgRates = this.mileageRates.get(request.organizationId) || [];

      for (const update of request.updates) {
        try {
          let targetRate: MileageRate | undefined;

          if (update.rateId) {
            targetRate = orgRates.find(r => r.id === update.rateId);
          } else if (update.rateType) {
            targetRate = orgRates.find(r => r.rateType === update.rateType && r.isActive);
          }

          if (!targetRate) {
            failed.push({
              rateId: update.rateId || 'unknown',
              error: 'Rate not found'
            });
            continue;
          }

          const oldRate = targetRate.rate;
          let newRate = update.newRate;

          // Apply global multiplier if specified
          if (request.globalMultiplier) {
            newRate = oldRate * (1 + request.globalMultiplier / 100);
          }

          // Update the rate
          const updateRequest: RateUpdateRequest = {
            rateId: targetRate.id,
            updates: {
              rate: newRate,
              effectiveDate: request.effectiveDate,
              metadata: {
                ...targetRate.metadata,
                changeReason: update.reason,
                lastUpdated: new Date()
              }
            },
            effectiveDate: request.effectiveDate,
            reason: update.reason
          };

          await this.updateMileageRate(updateRequest, updatedBy, request.organizationId);

          successful.push({
            rateId: targetRate.id,
            oldRate,
            newRate
          });

          // Estimate cost impact (simplified)
          const rateChange = newRate - oldRate;
          const estimatedAnnualMiles = 10000; // Average per rate
          totalCostImpact += rateChange * estimatedAnnualMiles;

        } catch (error) {
          failed.push({
            rateId: update.rateId || 'unknown',
            error: (error as Error).message
          });
        }
      }

      return {
        successful,
        failed,
        summary: {
          totalUpdated: successful.length,
          totalFailed: failed.length,
          estimatedCostImpact: totalCostImpact
        }
      };

    } catch (error) {
      throw error;
    }
  }

  async getRateComparisonAnalysis(
    organizationId: string
  ): Promise<RateComparisonAnalysis> {
    const currentRates = this.mileageRates.get(organizationId) || [];
    const activeRates = currentRates.filter(r => r.isActive);

    // Get industry benchmarks (mock data)
    const industryBenchmarks = {
      irsStandardRate: 0.67, // 2024 IRS rate
      industryAverage: 0.65,
      regionAverage: 0.66,
      competitorRates: [
        { company: 'Company A', rate: 0.68, source: 'Public Filing' },
        { company: 'Company B', rate: 0.64, source: 'Industry Survey' },
        { company: 'Company C', rate: 0.70, source: 'Benchmark Study' }
      ]
    };

    // Calculate cost impact (simplified)
    const estimatedAnnualMiles = 100000; // Organization total
    const currentAverageRate = activeRates.reduce((sum, r) => sum + r.rate, 0) / activeRates.length;
    const currentAnnualCost = estimatedAnnualMiles * currentAverageRate;
    const projectedCostWithIRS = estimatedAnnualMiles * industryBenchmarks.irsStandardRate;
    const projectedCostWithIndustryAvg = estimatedAnnualMiles * industryBenchmarks.industryAverage;
    const potentialSavings = Math.max(0, currentAnnualCost - Math.min(projectedCostWithIRS, projectedCostWithIndustryAvg));

    // Risk assessment
    const rateVariance = Math.abs(currentAverageRate - industryBenchmarks.irsStandardRate) / industryBenchmarks.irsStandardRate;
    const riskAssessment: 'LOW' | 'MEDIUM' | 'HIGH' = 
      rateVariance < 0.05 ? 'LOW' : rateVariance < 0.15 ? 'MEDIUM' : 'HIGH';

    // Generate recommendations
    const recommendations = this.generateRateRecommendations(
      activeRates,
      industryBenchmarks,
      { currentAnnualCost, projectedCostWithIRS, potentialSavings, riskAssessment }
    );

    return {
      organizationId,
      analysisDate: new Date(),
      currentRates: activeRates,
      industryBenchmarks,
      costImpactAnalysis: {
        currentAnnualCost,
        projectedCostWithIRS,
        projectedCostWithIndustryAvg,
        potentialSavings,
        riskAssessment
      },
      recommendations
    };
  }

  async getRateAuditReport(
    organizationId: string,
    startDate: Date,
    endDate: Date
  ): Promise<RateAuditReport> {
    const history = this.rateHistory.get(organizationId) || [];
    const periodHistory = history.filter(h => 
      h.updatedAt >= startDate && h.updatedAt <= endDate
    );

    // Calculate rate changes
    const rateChanges = periodHistory.map(h => {
      const previousRate = history
        .filter(prev => prev.id === h.id && prev.updatedAt < h.updatedAt)
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
      
      const oldRate = previousRate?.rate || 0;
      const changePercentage = oldRate > 0 ? ((h.rate - oldRate) / oldRate) * 100 : 0;
      
      return {
        rateId: h.id,
        rateName: h.name,
        changeDate: h.updatedAt,
        oldRate,
        newRate: h.rate,
        changePercentage,
        changedBy: h.changedBy,
        reason: h.changeReason,
        impactedTrips: Math.floor(Math.random() * 100), // Mock data
        costImpact: (h.rate - oldRate) * 1000 // Mock calculation
      };
    });

    // Compliance status
    const currentRates = this.mileageRates.get(organizationId) || [];
    const activeRates = currentRates.filter(r => r.isActive);
    const irsRate = activeRates.find(r => r.rateType === 'IRS_STANDARD');
    const outOfDateRates = activeRates.filter(r => {
      const daysSinceUpdate = (new Date().getTime() - r.updatedAt.getTime()) / (1000 * 60 * 60 * 24);
      return daysSinceUpdate > 365; // More than a year old
    }).length;

    const complianceStatus = {
      irsCompliant: !!irsRate && irsRate.rate === 0.67, // 2024 IRS rate
      lastIRSUpdate: irsRate?.updatedAt || new Date('2023-01-01'),
      nextRequiredReview: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // One year from now
      outOfDateRates,
      complianceScore: Math.max(0, 100 - (outOfDateRates * 10)) // Simplified scoring
    };

    // Usage statistics (mock data)
    const usageStatistics = {
      totalTrips: 1250,
      totalMileage: 45000,
      totalReimbursements: 30150,
      averageRateUsed: 0.67,
      mostUsedRate: activeRates[0]?.name || 'N/A',
      leastUsedRate: activeRates[activeRates.length - 1]?.name || 'N/A'
    };

    // Detect anomalies
    const anomalies = this.detectRateAnomalies(activeRates, rateChanges);

    return {
      organizationId,
      reportPeriod: { startDate, endDate },
      rateChanges,
      complianceStatus,
      usageStatistics,
      anomalies
    };
  }

  async getMileageRates(
    organizationId: string,
    filters: {
      rateType?: string;
      isActive?: boolean;
      effectiveDate?: Date;
      includeExpired?: boolean;
    } = {}
  ): Promise<MileageRate[]> {
    let rates = this.mileageRates.get(organizationId) || [];

    // Apply filters
    if (filters.rateType) {
      rates = rates.filter(r => r.rateType === filters.rateType);
    }

    if (filters.isActive !== undefined) {
      rates = rates.filter(r => r.isActive === filters.isActive);
    }

    if (filters.effectiveDate) {
      rates = rates.filter(r => r.effectiveDate <= filters.effectiveDate!);
    }

    if (!filters.includeExpired) {
      const now = new Date();
      rates = rates.filter(r => !r.expiryDate || r.expiryDate > now);
    }

    return rates.sort((a, b) => b.effectiveDate.getTime() - a.effectiveDate.getTime());
  }

  // Private helper methods
  private async validateRateData(rateData: Omit<MileageRate, 'id' | 'createdAt' | 'updatedAt'>): Promise<void> {
    if (!rateData.name || rateData.name.trim().length === 0) {
      throw new Error('Rate name is required');
    }

    if (!rateData.rate || rateData.rate <= 0) {
      throw new Error('Rate must be positive');
    }

    if (rateData.rate > 5.00) {
      throw new Error('Rate seems unusually high (>$5.00). Please verify.');
    }

    if (!rateData.currency) {
      throw new Error('Currency is required');
    }

    if (!rateData.effectiveDate) {
      throw new Error('Effective date is required');
    }

    if (rateData.expiryDate && rateData.expiryDate <= rateData.effectiveDate) {
      throw new Error('Expiry date must be after effective date');
    }
  }

  private async validateRateValue(rate: number, currency: string): Promise<void> {
    if (rate <= 0) {
      throw new Error('Rate must be positive');
    }

    if (rate > 5.00 && currency === 'USD') {
      throw new Error('Rate seems unusually high for USD. Please verify.');
    }
  }

  private async checkRateConflicts(rateData: Omit<MileageRate, 'id' | 'createdAt' | 'updatedAt'>): Promise<void> {
    const existingRates = this.mileageRates.get(rateData.organizationId) || [];
    
    // Check for overlapping effective periods with same applicability
    const conflictingRates = existingRates.filter(existing => {
      if (!existing.isActive || existing.rateType !== rateData.rateType) {
        return false;
      }

      // Check date overlap
      const newStart = rateData.effectiveDate;
      const newEnd = rateData.expiryDate || new Date('2099-12-31');
      const existingStart = existing.effectiveDate;
      const existingEnd = existing.expiryDate || new Date('2099-12-31');

      return newStart < existingEnd && newEnd > existingStart;
    });

    if (conflictingRates.length > 0) {
      throw new Error(`Rate conflicts with existing rate: ${conflictingRates[0].name}`);
    }
  }

  private async findApplicableRates(request: RateCalculationRequest): Promise<MileageRate[]> {
    const orgRates = this.mileageRates.get(request.organizationId) || [];
    
    return orgRates.filter(rate => {
      // Must be active and effective
      if (!rate.isActive || rate.effectiveDate > request.tripDate) {
        return false;
      }

      // Must not be expired
      if (rate.expiryDate && rate.expiryDate <= request.tripDate) {
        return false;
      }

      // Check applicability rules
      const rules = rate.applicabilityRules;
      
      if (rules.employeeRoles && !this.checkEmployeeRole(request.employeeId, rules.employeeRoles)) {
        return false;
      }

      if (rules.departments && request.departmentId && !rules.departments.includes(request.departmentId)) {
        return false;
      }

      if (rules.regions && request.region && !rules.regions.includes(request.region)) {
        return false;
      }

      if (rules.projects && request.projectId && !rules.projects.includes(request.projectId)) {
        return false;
      }

      if (rules.minimumDistance && request.distance < rules.minimumDistance) {
        return false;
      }

      if (rules.maximumDistance && request.distance > rules.maximumDistance) {
        return false;
      }

      return true;
    });
  }

  private selectBestRate(rates: MileageRate[], request: RateCalculationRequest): MileageRate {
    // Priority order: EMPLOYEE_SPECIFIC > VEHICLE_SPECIFIC > PROJECT_SPECIFIC > REGION_SPECIFIC > COMPANY_CUSTOM > IRS_STANDARD
    const priorityOrder = {
      'EMPLOYEE_SPECIFIC': 6,
      'VEHICLE_SPECIFIC': 5,
      'PROJECT_SPECIFIC': 4,
      'REGION_SPECIFIC': 3,
      'COMPANY_CUSTOM': 2,
      'IRS_STANDARD': 1
    };

    return rates.sort((a, b) => {
      const priorityA = priorityOrder[a.rateType] || 0;
      const priorityB = priorityOrder[b.rateType] || 0;
      
      if (priorityA !== priorityB) {
        return priorityB - priorityA;
      }
      
      // If same priority, prefer more recent effective date
      return b.effectiveDate.getTime() - a.effectiveDate.getTime();
    })[0];
  }

  private async calculateAmount(rate: MileageRate, request: RateCalculationRequest): Promise<{
    baseAmount: number;
    tieredAmounts?: Array<{ tier: string; miles: number; rate: number; amount: number }>;
    multipliers?: Array<{ type: string; multiplier: number; amount: number }>;
    totalAmount: number;
  }> {
    let baseAmount = 0;
    const tieredAmounts = [];
    const multipliers = [];

    // Calculate base amount
    if (rate.rateStructure.tieredRates && rate.rateStructure.tieredRates.length > 0) {
      // Tiered rate calculation
      let remainingMiles = request.distance;
      
      for (const tier of rate.rateStructure.tieredRates) {
        if (remainingMiles <= 0) break;
        
        const tierMiles = tier.toMiles ? 
          Math.min(remainingMiles, tier.toMiles - tier.fromMiles) : 
          remainingMiles;
        
        const tierAmount = tierMiles * tier.rate;
        baseAmount += tierAmount;
        
        tieredAmounts.push({
          tier: tier.description,
          miles: tierMiles,
          rate: tier.rate,
          amount: tierAmount
        });
        
        remainingMiles -= tierMiles;
      }
    } else {
      // Simple rate calculation
      baseAmount = request.distance * rate.rateStructure.baseRate;
    }

    let totalAmount = baseAmount;

    // Apply multipliers
    if (request.isWeekend && rate.rateStructure.weekendMultiplier) {
      const multiplierAmount = baseAmount * (rate.rateStructure.weekendMultiplier - 1);
      multipliers.push({
        type: 'Weekend',
        multiplier: rate.rateStructure.weekendMultiplier,
        amount: multiplierAmount
      });
      totalAmount += multiplierAmount;
    }

    if (request.isHoliday && rate.rateStructure.holidayMultiplier) {
      const multiplierAmount = baseAmount * (rate.rateStructure.holidayMultiplier - 1);
      multipliers.push({
        type: 'Holiday',
        multiplier: rate.rateStructure.holidayMultiplier,
        amount: multiplierAmount
      });
      totalAmount += multiplierAmount;
    }

    if (request.isOvertime && rate.rateStructure.overtimeMultiplier) {
      const multiplierAmount = baseAmount * (rate.rateStructure.overtimeMultiplier - 1);
      multipliers.push({
        type: 'Overtime',
        multiplier: rate.rateStructure.overtimeMultiplier,
        amount: multiplierAmount
      });
      totalAmount += multiplierAmount;
    }

    return {
      baseAmount,
      tieredAmounts: tieredAmounts.length > 0 ? tieredAmounts : undefined,
      multipliers: multipliers.length > 0 ? multipliers : undefined,
      totalAmount: Math.round(totalAmount * 100) / 100 // Round to 2 decimal places
    };
  }

  private calculateSimpleAmount(rate: MileageRate, distance: number): number {
    return Math.round(distance * rate.rateStructure.baseRate * 100) / 100;
  }

  private getRateSelectionReason(rate: MileageRate, request: RateCalculationRequest): string {
    switch (rate.rateType) {
      case 'IRS_STANDARD':
        return 'IRS standard mileage rate';
      case 'COMPANY_CUSTOM':
        return 'Company custom rate';
      case 'VEHICLE_SPECIFIC':
        return 'Vehicle-specific rate';
      case 'EMPLOYEE_SPECIFIC':
        return 'Employee-specific rate';
      case 'REGION_SPECIFIC':
        return 'Region-specific rate';
      case 'PROJECT_SPECIFIC':
        return 'Project-specific rate';
      default:
        return 'Alternative rate option';
    }
  }

  private generateWarnings(rate: MileageRate, request: RateCalculationRequest, calculation: any): string[] {
    const warnings = [];

    // Check if rate is close to expiry
    if (rate.expiryDate) {
      const daysToExpiry = Math.ceil((rate.expiryDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
      if (daysToExpiry <= 30) {
        warnings.push(`Rate expires in ${daysToExpiry} days`);
      }
    }

    // Check for high amounts
    if (calculation.totalAmount > 500) {
      warnings.push('High mileage reimbursement amount - may require additional approval');
    }

    // Check for unusual distances
    if (request.distance > 500) {
      warnings.push('Unusually long trip distance - please verify');
    }

    return warnings;
  }

  private generateComplianceNotes(rate: MileageRate, request: RateCalculationRequest): string[] {
    const notes = [];

    if (rate.rateType === 'IRS_STANDARD') {
      notes.push('Using IRS standard mileage rate - tax deductible for business use');
    }

    if (rate.complianceInfo.taxImplications) {
      notes.push(rate.complianceInfo.taxImplications);
    }

    if (rate.complianceInfo.complianceNotes) {
      notes.push(rate.complianceInfo.complianceNotes);
    }

    return notes;
  }

  private generateRateRecommendations(
    currentRates: MileageRate[],
    benchmarks: any,
    costAnalysis: any
  ): RateComparisonAnalysis['recommendations'] {
    const recommendations = [];

    // IRS compliance recommendation
    const irsRate = currentRates.find(r => r.rateType === 'IRS_STANDARD');
    if (!irsRate || irsRate.rate !== benchmarks.irsStandardRate) {
      recommendations.push({
        type: 'COMPLIANCE_UPDATE' as const,
        priority: 'HIGH' as const,
        description: 'Update IRS standard rate to current year rate',
        estimatedImpact: Math.abs(costAnalysis.currentAnnualCost - costAnalysis.projectedCostWithIRS),
        implementationEffort: 'LOW' as const,
        timeline: 'Immediate'
      });
    }

    // Cost optimization recommendation
    if (costAnalysis.potentialSavings > 5000) {
      recommendations.push({
        type: 'COST_OPTIMIZATION' as const,
        priority: 'MEDIUM' as const,
        description: 'Consider adjusting rates to industry average for cost savings',
        estimatedImpact: costAnalysis.potentialSavings,
        implementationEffort: 'MEDIUM' as const,
        timeline: '30-60 days'
      });
    }

    return recommendations;
  }

  private detectRateAnomalies(rates: MileageRate[], changes: any[]): RateAuditReport['anomalies'] {
    const anomalies = [];

    // Detect unusual rates
    const unusualRates = rates.filter(r => r.rate > 1.50 || r.rate < 0.30);
    if (unusualRates.length > 0) {
      anomalies.push({
        type: 'UNUSUAL_RATE' as const,
        description: 'Rates outside normal range ($0.30 - $1.50)',
        severity: 'MEDIUM' as const,
        affectedRecords: unusualRates.length,
        recommendedAction: 'Review rate justification and documentation'
      });
    }

    return anomalies;
  }

  private checkEmployeeRole(employeeId: string, allowedRoles: string[]): boolean {
    // Mock implementation - in production, would check actual employee roles
    return true; // Simplified for testing
  }

  private initializeDefaultRates(): void {
    const defaultRates: MileageRate[] = [
      {
        id: 'rate-irs-2024',
        organizationId: 'org-123',
        name: 'IRS Standard Rate 2024',
        description: 'IRS standard mileage rate for business use',
        rate: 0.67,
        currency: 'USD',
        unit: 'MILES',
        effectiveDate: new Date('2024-01-01'),
        isActive: true,
        rateType: 'IRS_STANDARD',
        applicabilityRules: {},
        rateStructure: {
          baseRate: 0.67
        },
        complianceInfo: {
          source: 'IRS Publication 463',
          lastReviewDate: new Date('2024-01-01'),
          nextReviewDate: new Date('2025-01-01'),
          taxImplications: 'Tax deductible for business use',
          complianceNotes: 'Updated annually by IRS'
        },
        metadata: {
          autoUpdate: true,
          updateSource: 'IRS',
          lastUpdated: new Date('2024-01-01')
        },
        createdBy: 'system',
        lastModifiedBy: 'system',
        createdAt: new Date('2024-01-01'),
        updatedAt: new Date('2024-01-01')
      }
    ];

    this.mileageRates.set('org-123', defaultRates);
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
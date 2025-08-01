import { EntityManager } from '@mikro-orm/core';
import { AuditLogService } from './AuditLogService';

export interface TravelExpense {
  id: string;
  organizationId: string;
  employeeId: string;
  tripId?: string;
  expenseType: 'MEALS' | 'LODGING' | 'TRANSPORTATION' | 'INCIDENTALS' | 'PARKING' | 'TOLLS' | 'OTHER';
  category: string;
  subcategory?: string;
  description: string;
  amount: number;
  currency: string;
  exchangeRate?: number;
  baseAmount?: number; // Amount in organization's base currency
  expenseDate: Date;
  location: {
    city: string;
    state?: string;
    country: string;
    coordinates?: {
      latitude: number;
      longitude: number;
    };
  };
  vendor?: {
    name: string;
    address?: string;
    taxId?: string;
    category?: string;
  };
  receiptInfo?: {
    hasReceipt: boolean;
    receiptUrl?: string;
    receiptNumber?: string;
    receiptDate?: Date;
  };
  perDiemInfo?: {
    isPerDiem: boolean;
    perDiemRate?: number;
    perDiemType?: 'MEALS' | 'LODGING' | 'INCIDENTALS';
    actualAmount?: number;
    perDiemAmount?: number;
    reimbursableAmount?: number;
  };
  policyCompliance: {
    isCompliant: boolean;
    violations?: Array<{
      rule: string;
      severity: 'LOW' | 'MEDIUM' | 'HIGH';
      description: string;
      suggestedAction?: string;
    }>;
    approvalRequired?: boolean;
    requiresJustification?: boolean;
  };
  businessJustification?: {
    purpose: string;
    businessNeed: string;
    attendees?: string[];
    clientInfo?: {
      clientName: string;
      projectId?: string;
      dealValue?: number;
    };
  };
  taxInfo?: {
    isTaxable: boolean;
    taxCategory?: string;
    deductible?: boolean;
    deductiblePercentage?: number;
  };
  projectAllocation?: {
    projectId: string;
    percentage: number;
    billable: boolean;
  }[];
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REQUIRES_REVIEW';
  approvalHistory?: Array<{
    approver: string;
    action: 'APPROVED' | 'REJECTED' | 'REQUESTED_INFO';
    timestamp: Date;
    comments?: string;
  }>;
  metadata: {
    source: 'MANUAL' | 'RECEIPT_SCAN' | 'CREDIT_CARD' | 'MOBILE_APP' | 'INTEGRATION';
    confidence?: number;
    flags?: string[];
    tags?: string[];
  };
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TravelTrip {
  id: string;
  organizationId: string;
  employeeId: string;
  tripName: string;
  purpose: string;
  destination: {
    city: string;
    state?: string;
    country: string;
  };
  startDate: Date;
  endDate: Date;
  status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  budget?: {
    totalBudget: number;
    currency: string;
    breakdown: {
      meals: number;
      lodging: number;
      transportation: number;
      incidentals: number;
      other: number;
    };
  };
  actualExpenses?: {
    totalAmount: number;
    currency: string;
    breakdown: {
      meals: number;
      lodging: number;
      transportation: number;
      incidentals: number;
      other: number;
    };
  };
  perDiemRates?: {
    meals: number;
    lodging: number;
    incidentals: number;
    currency: string;
    source: string; // 'GSA', 'COMPANY_POLICY', 'CUSTOM'
  };
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  expenses: string[]; // Array of expense IDs
  createdAt: Date;
  updatedAt: Date;
}

export interface PerDiemRate {
  id: string;
  organizationId: string;
  location: {
    city?: string;
    state?: string;
    country: string;
    region?: string;
  };
  rates: {
    meals: number;
    lodging: number;
    incidentals: number;
    total: number;
  };
  currency: string;
  effectiveDate: Date;
  expiryDate?: Date;
  source: 'GSA' | 'COMPANY_POLICY' | 'CUSTOM' | 'GOVERNMENT';
  rateType: 'STANDARD' | 'HIGH_COST' | 'LIMITED';
  seasonalAdjustments?: Array<{
    startDate: Date;
    endDate: Date;
    multiplier: number;
    reason: string;
  }>;
  metadata: {
    lastUpdated: Date;
    updateSource?: string;
    notes?: string;
  };
}

export interface TravelPolicy {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  isActive: boolean;
  effectiveDate: Date;
  rules: {
    meals: {
      maxPerMeal: number;
      maxPerDay: number;
      requiresReceipt: boolean;
      receiptThreshold: number;
      allowedCategories: string[];
      alcoholPolicy: 'ALLOWED' | 'NOT_ALLOWED' | 'LIMITED';
      alcoholLimit?: number;
    };
    lodging: {
      maxPerNight: number;
      requiresReceipt: boolean;
      allowedTypes: string[]; // 'HOTEL', 'AIRBNB', 'EXTENDED_STAY'
      advanceBookingRequired: boolean;
      advanceBookingDays?: number;
    };
    transportation: {
      preferredMethods: string[]; // 'FLIGHT', 'TRAIN', 'CAR_RENTAL', 'PERSONAL_VEHICLE'
      flightClass: 'ECONOMY' | 'BUSINESS' | 'FIRST';
      advanceBookingRequired: boolean;
      advanceBookingDays?: number;
      mileageRate?: number;
    };
    incidentals: {
      maxPerDay: number;
      allowedCategories: string[];
      requiresJustification: boolean;
    };
    general: {
      requiresPreApproval: boolean;
      preApprovalThreshold: number;
      maxTripDuration: number;
      internationalTravelApproval: boolean;
      receiptRetentionDays: number;
    };
  };
  approvalMatrix: Array<{
    condition: {
      amountRange?: { min: number; max: number };
      expenseTypes?: string[];
      locations?: string[];
      employeeRoles?: string[];
    };
    approvers: Array<{
      role: string;
      level: number;
      required: boolean;
    }>;
  }>;
  violations: {
    autoReject: string[]; // Rule violations that auto-reject
    requiresJustification: string[]; // Rule violations that require justification
    flagForReview: string[]; // Rule violations that flag for manual review
  };
  createdAt: Date;
  updatedAt: Date;
}

export interface TravelExpenseReport {
  id: string;
  organizationId: string;
  employeeId: string;
  tripId?: string;
  reportName: string;
  reportPeriod: {
    startDate: Date;
    endDate: Date;
  };
  expenses: string[]; // Array of expense IDs
  summary: {
    totalAmount: number;
    currency: string;
    expenseCount: number;
    breakdown: {
      meals: number;
      lodging: number;
      transportation: number;
      incidentals: number;
      other: number;
    };
    perDiemSavings?: number;
    policyViolations: number;
  };
  status: 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'PAID';
  submittedAt?: Date;
  approvedAt?: Date;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface TravelAnalytics {
  organizationId: string;
  period: {
    startDate: Date;
    endDate: Date;
  };
  summary: {
    totalExpenses: number;
    totalAmount: number;
    averageExpenseAmount: number;
    topExpenseCategories: Array<{
      category: string;
      amount: number;
      percentage: number;
    }>;
    topDestinations: Array<{
      location: string;
      tripCount: number;
      totalAmount: number;
    }>;
    topSpenders: Array<{
      employeeId: string;
      employeeName: string;
      totalAmount: number;
      expenseCount: number;
    }>;
  };
  trends: {
    monthlySpending: Array<{
      month: string;
      amount: number;
      expenseCount: number;
    }>;
    categoryTrends: Array<{
      category: string;
      trend: 'INCREASING' | 'DECREASING' | 'STABLE';
      changePercentage: number;
    }>;
  };
  compliance: {
    overallComplianceRate: number;
    violationsByType: Array<{
      violationType: string;
      count: number;
      totalAmount: number;
    }>;
    perDiemUtilization: {
      averageUtilization: number;
      totalSavings: number;
      utilizationByCategory: {
        meals: number;
        lodging: number;
        incidentals: number;
      };
    };
  };
  costOptimization: {
    potentialSavings: number;
    recommendations: Array<{
      type: 'POLICY_ADJUSTMENT' | 'VENDOR_NEGOTIATION' | 'BOOKING_OPTIMIZATION' | 'PER_DIEM_ADJUSTMENT';
      description: string;
      estimatedSavings: number;
      priority: 'LOW' | 'MEDIUM' | 'HIGH';
    }>;
  };
}

export class TravelExpenseIntegrationService {
  private auditLogService: AuditLogService;
  private travelExpenses: Map<string, TravelExpense[]> = new Map();
  private travelTrips: Map<string, TravelTrip[]> = new Map();
  private perDiemRates: Map<string, PerDiemRate[]> = new Map();
  private travelPolicies: Map<string, TravelPolicy[]> = new Map();

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.initializeDefaultData();
  }

  async createTravelExpense(
    expenseData: Omit<TravelExpense, 'id' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<TravelExpense> {
    try {
      // Validate expense data
      await this.validateExpenseData(expenseData);

      // Check travel policy compliance
      const complianceResult = await this.checkPolicyCompliance(expenseData);

      // Calculate per diem if applicable
      const perDiemInfo = await this.calculatePerDiem(expenseData);

      // Create expense
      const expense: TravelExpense = {
        ...expenseData,
        id: this.generateId(),
        policyCompliance: complianceResult,
        perDiemInfo,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Store expense
      const orgExpenses = this.travelExpenses.get(expense.organizationId) || [];
      orgExpenses.push(expense);
      this.travelExpenses.set(expense.organizationId, orgExpenses);

      // Update trip if associated
      if (expense.tripId) {
        await this.updateTripExpenses(expense.tripId, expense.organizationId);
      }

      // Log expense creation
      await this.auditLogService.logAction({
        organizationId: expense.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'TRAVEL_EXPENSE_CREATED',
        resource: 'TRAVEL_EXPENSE',
        resourceId: expense.id,
        details: {
          expenseType: expense.expenseType,
          amount: expense.amount,
          currency: expense.currency,
          location: expense.location,
          isCompliant: expense.policyCompliance.isCompliant,
          violations: expense.policyCompliance.violations?.length || 0
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: expense.policyCompliance.isCompliant ? 'LOW' : 'MEDIUM',
        category: 'TRAVEL_EXPENSE_MANAGEMENT',
        success: true
      });

      return expense;

    } catch (error) {
      // Log expense creation failure
      await this.auditLogService.logAction({
        organizationId: expenseData.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'TRAVEL_EXPENSE_CREATE_FAILED',
        resource: 'TRAVEL_EXPENSE',
        resourceId: 'unknown',
        details: {
          error: error.message,
          expenseType: expenseData.expenseType,
          amount: expenseData.amount
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'TRAVEL_EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async createTravelTrip(
    tripData: Omit<TravelTrip, 'id' | 'expenses' | 'createdAt' | 'updatedAt'>,
    createdBy: string
  ): Promise<TravelTrip> {
    try {
      // Validate trip data
      await this.validateTripData(tripData);

      // Get per diem rates for destination
      const perDiemRates = await this.getPerDiemRates(
        tripData.organizationId,
        tripData.destination
      );

      // Create trip
      const trip: TravelTrip = {
        ...tripData,
        id: this.generateId(),
        expenses: [],
        perDiemRates: perDiemRates ? {
          meals: perDiemRates.rates.meals,
          lodging: perDiemRates.rates.lodging,
          incidentals: perDiemRates.rates.incidentals,
          currency: perDiemRates.currency,
          source: perDiemRates.source
        } : undefined,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Store trip
      const orgTrips = this.travelTrips.get(trip.organizationId) || [];
      orgTrips.push(trip);
      this.travelTrips.set(trip.organizationId, orgTrips);

      // Log trip creation
      await this.auditLogService.logAction({
        organizationId: trip.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'TRAVEL_TRIP_CREATED',
        resource: 'TRAVEL_TRIP',
        resourceId: trip.id,
        details: {
          tripName: trip.tripName,
          destination: trip.destination,
          startDate: trip.startDate,
          endDate: trip.endDate,
          budget: trip.budget?.totalBudget,
          perDiemRates: trip.perDiemRates
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'TRAVEL_EXPENSE_MANAGEMENT',
        success: true
      });

      return trip;

    } catch (error) {
      // Log trip creation failure
      await this.auditLogService.logAction({
        organizationId: tripData.organizationId,
        userId: createdBy,
        userEmail: '',
        action: 'TRAVEL_TRIP_CREATE_FAILED',
        resource: 'TRAVEL_TRIP',
        resourceId: 'unknown',
        details: {
          error: error.message,
          tripName: tripData.tripName,
          destination: tripData.destination
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'TRAVEL_EXPENSE_MANAGEMENT',
        success: false
      });

      throw error;
    }
  }

  async categorizeTravelExpense(
    expenseData: {
      description: string;
      amount: number;
      vendor?: string;
      location: string;
      receiptText?: string;
    }
  ): Promise<{
    expenseType: TravelExpense['expenseType'];
    category: string;
    subcategory?: string;
    confidence: number;
    suggestions?: Array<{
      type: TravelExpense['expenseType'];
      category: string;
      confidence: number;
      reason: string;
    }>;
  }> {
    const description = expenseData.description.toLowerCase();
    const vendor = expenseData.vendor?.toLowerCase() || '';
    const receiptText = expenseData.receiptText?.toLowerCase() || '';
    const combinedText = `${description} ${vendor} ${receiptText}`.trim();

    // Define categorization rules
    const rules = [
      // Meals
      {
        type: 'MEALS' as const,
        category: 'Restaurant',
        keywords: ['restaurant', 'cafe', 'diner', 'bistro', 'grill', 'bar', 'pub', 'food', 'meal', 'breakfast', 'lunch', 'dinner'],
        vendors: ['mcdonalds', 'starbucks', 'subway', 'chipotle', 'panera'],
        confidence: 0.9
      },
      {
        type: 'MEALS' as const,
        category: 'Fast Food',
        keywords: ['fast food', 'drive thru', 'quick service'],
        vendors: ['mcdonalds', 'burger king', 'taco bell', 'kfc', 'wendys'],
        confidence: 0.85
      },
      {
        type: 'MEALS' as const,
        category: 'Grocery',
        keywords: ['grocery', 'supermarket', 'market', 'provisions'],
        vendors: ['walmart', 'target', 'safeway', 'kroger', 'whole foods'],
        confidence: 0.8
      },

      // Lodging
      {
        type: 'LODGING' as const,
        category: 'Hotel',
        keywords: ['hotel', 'inn', 'resort', 'lodge', 'accommodation', 'stay', 'night'],
        vendors: ['marriott', 'hilton', 'hyatt', 'holiday inn', 'best western'],
        confidence: 0.95
      },
      {
        type: 'LODGING' as const,
        category: 'Vacation Rental',
        keywords: ['airbnb', 'vrbo', 'rental', 'apartment', 'condo'],
        vendors: ['airbnb', 'vrbo', 'homeaway'],
        confidence: 0.9
      },

      // Transportation
      {
        type: 'TRANSPORTATION' as const,
        category: 'Flight',
        keywords: ['airline', 'flight', 'airfare', 'aviation', 'airport'],
        vendors: ['delta', 'american airlines', 'united', 'southwest', 'jetblue'],
        confidence: 0.95
      },
      {
        type: 'TRANSPORTATION' as const,
        category: 'Car Rental',
        keywords: ['car rental', 'rental car', 'vehicle rental'],
        vendors: ['hertz', 'avis', 'enterprise', 'budget', 'alamo'],
        confidence: 0.9
      },
      {
        type: 'TRANSPORTATION' as const,
        category: 'Taxi/Rideshare',
        keywords: ['taxi', 'uber', 'lyft', 'cab', 'rideshare'],
        vendors: ['uber', 'lyft', 'taxi'],
        confidence: 0.85
      },
      {
        type: 'TRANSPORTATION' as const,
        category: 'Public Transit',
        keywords: ['metro', 'subway', 'bus', 'train', 'transit', 'rail'],
        vendors: ['metro', 'amtrak', 'greyhound'],
        confidence: 0.8
      },

      // Parking and Tolls
      {
        type: 'PARKING' as const,
        category: 'Parking',
        keywords: ['parking', 'garage', 'meter', 'valet'],
        vendors: ['parkwhiz', 'spothero'],
        confidence: 0.9
      },
      {
        type: 'TOLLS' as const,
        category: 'Tolls',
        keywords: ['toll', 'turnpike', 'bridge', 'tunnel'],
        vendors: ['ezpass', 'sunpass'],
        confidence: 0.9
      },

      // Incidentals
      {
        type: 'INCIDENTALS' as const,
        category: 'Communication',
        keywords: ['phone', 'internet', 'wifi', 'roaming', 'data'],
        vendors: ['verizon', 'att', 'tmobile'],
        confidence: 0.8
      },
      {
        type: 'INCIDENTALS' as const,
        category: 'Laundry',
        keywords: ['laundry', 'dry clean', 'cleaning'],
        vendors: [],
        confidence: 0.85
      }
    ];

    // Score each rule
    const scores = rules.map(rule => {
      let score = 0;
      let matchedKeywords = 0;
      let matchedVendors = 0;

      // Check keywords
      for (const keyword of rule.keywords) {
        if (combinedText.includes(keyword)) {
          score += rule.confidence * 0.7;
          matchedKeywords++;
        }
      }

      // Check vendors
      for (const vendorName of rule.vendors) {
        if (vendor.includes(vendorName) || combinedText.includes(vendorName)) {
          score += rule.confidence * 0.9;
          matchedVendors++;
        }
      }

      // Amount-based hints
      if (rule.type === 'MEALS' && expenseData.amount < 100) {
        score += 0.1;
      } else if (rule.type === 'LODGING' && expenseData.amount > 50) {
        score += 0.1;
      } else if (rule.type === 'TRANSPORTATION' && expenseData.amount > 20) {
        score += 0.1;
      }

      return {
        ...rule,
        score: Math.min(score, 1.0),
        matchedKeywords,
        matchedVendors,
        reason: `Matched ${matchedKeywords} keywords and ${matchedVendors} vendors`
      };
    });

    // Sort by score
    scores.sort((a, b) => b.score - a.score);

    // Get best match
    const bestMatch = scores[0];
    
    // Generate suggestions (top 3 alternatives)
    const suggestions = scores
      .slice(1, 4)
      .filter(s => s.score > 0.3)
      .map(s => ({
        type: s.type,
        category: s.category,
        confidence: s.score,
        reason: s.reason
      }));

    // Determine subcategory based on amount and context
    let subcategory: string | undefined;
    if (bestMatch.type === 'MEALS') {
      if (expenseData.amount < 15) {
        subcategory = 'Breakfast';
      } else if (expenseData.amount < 25) {
        subcategory = 'Lunch';
      } else {
        subcategory = 'Dinner';
      }
    } else if (bestMatch.type === 'TRANSPORTATION' && bestMatch.category === 'Flight') {
      subcategory = expenseData.amount > 500 ? 'International' : 'Domestic';
    }

    return {
      expenseType: bestMatch.type,
      category: bestMatch.category,
      subcategory,
      confidence: bestMatch.score,
      suggestions: suggestions.length > 0 ? suggestions : undefined
    };
  }

  async calculatePerDiem(
    expenseData: Partial<TravelExpense>
  ): Promise<TravelExpense['perDiemInfo']> {
    if (!expenseData.location || !expenseData.expenseType) {
      return undefined;
    }

    // Only calculate per diem for meals, lodging, and incidentals
    if (!['MEALS', 'LODGING', 'INCIDENTALS'].includes(expenseData.expenseType)) {
      return undefined;
    }

    // Get per diem rates for location
    const perDiemRates = await this.getPerDiemRates(
      expenseData.organizationId!,
      expenseData.location
    );

    if (!perDiemRates) {
      return undefined;
    }

    let perDiemRate = 0;
    let perDiemType: 'MEALS' | 'LODGING' | 'INCIDENTALS';

    switch (expenseData.expenseType) {
      case 'MEALS':
        perDiemRate = perDiemRates.rates.meals;
        perDiemType = 'MEALS';
        break;
      case 'LODGING':
        perDiemRate = perDiemRates.rates.lodging;
        perDiemType = 'LODGING';
        break;
      case 'INCIDENTALS':
        perDiemRate = perDiemRates.rates.incidentals;
        perDiemType = 'INCIDENTALS';
        break;
      default:
        return undefined;
    }

    const actualAmount = expenseData.amount || 0;
    const perDiemAmount = perDiemRate;
    const reimbursableAmount = Math.min(actualAmount, perDiemAmount);

    return {
      isPerDiem: true,
      perDiemRate,
      perDiemType,
      actualAmount,
      perDiemAmount,
      reimbursableAmount
    };
  }

  async checkPolicyCompliance(
    expenseData: Partial<TravelExpense>
  ): Promise<TravelExpense['policyCompliance']> {
    const policy = await this.getTravelPolicy(expenseData.organizationId!);
    
    if (!policy) {
      return {
        isCompliant: true,
        approvalRequired: false,
        requiresJustification: false
      };
    }

    const violations = [];
    let approvalRequired = false;
    let requiresJustification = false;

    const amount = expenseData.amount || 0;
    const expenseType = expenseData.expenseType;

    // Check general rules
    if (policy.rules.general.requiresPreApproval && 
        amount >= policy.rules.general.preApprovalThreshold) {
      approvalRequired = true;
    }

    // Check expense type specific rules
    switch (expenseType) {
      case 'MEALS':
        if (amount > policy.rules.meals.maxPerDay) {
          violations.push({
            rule: 'MEALS_DAILY_LIMIT',
            severity: 'HIGH' as const,
            description: `Meal expense exceeds daily limit of $${policy.rules.meals.maxPerDay}`,
            suggestedAction: 'Reduce amount or provide business justification'
          });
        }
        
        if (amount >= policy.rules.meals.receiptThreshold && !expenseData.receiptInfo?.hasReceipt) {
          violations.push({
            rule: 'MEALS_RECEIPT_REQUIRED',
            severity: 'MEDIUM' as const,
            description: `Receipt required for meal expenses over $${policy.rules.meals.receiptThreshold}`,
            suggestedAction: 'Attach receipt or reduce amount'
          });
        }
        break;

      case 'LODGING':
        if (amount > policy.rules.lodging.maxPerNight) {
          violations.push({
            rule: 'LODGING_NIGHTLY_LIMIT',
            severity: 'HIGH' as const,
            description: `Lodging expense exceeds nightly limit of $${policy.rules.lodging.maxPerNight}`,
            suggestedAction: 'Provide business justification for premium accommodation'
          });
        }

        if (policy.rules.lodging.requiresReceipt && !expenseData.receiptInfo?.hasReceipt) {
          violations.push({
            rule: 'LODGING_RECEIPT_REQUIRED',
            severity: 'HIGH' as const,
            description: 'Receipt required for all lodging expenses',
            suggestedAction: 'Attach lodging receipt'
          });
        }
        break;

      case 'INCIDENTALS':
        if (amount > policy.rules.incidentals.maxPerDay) {
          violations.push({
            rule: 'INCIDENTALS_DAILY_LIMIT',
            severity: 'MEDIUM' as const,
            description: `Incidental expense exceeds daily limit of $${policy.rules.incidentals.maxPerDay}`,
            suggestedAction: 'Reduce amount or provide justification'
          });
        }

        if (policy.rules.incidentals.requiresJustification) {
          requiresJustification = true;
        }
        break;
    }

    // Check for auto-rejection violations
    const hasAutoRejectViolations = violations.some(v => 
      policy.violations.autoReject.includes(v.rule)
    );

    // Check for justification requirements
    const hasJustificationViolations = violations.some(v => 
      policy.violations.requiresJustification.includes(v.rule)
    );

    if (hasJustificationViolations) {
      requiresJustification = true;
    }

    // Check for review requirements
    const hasReviewViolations = violations.some(v => 
      policy.violations.flagForReview.includes(v.rule)
    );

    if (hasReviewViolations) {
      approvalRequired = true;
    }

    return {
      isCompliant: violations.length === 0 && !hasAutoRejectViolations,
      violations: violations.length > 0 ? violations : undefined,
      approvalRequired: approvalRequired || hasAutoRejectViolations,
      requiresJustification: requiresJustification || hasJustificationViolations
    };
  }

  async generateTravelAnalytics(
    organizationId: string,
    startDate: Date,
    endDate: Date
  ): Promise<TravelAnalytics> {
    const expenses = this.travelExpenses.get(organizationId) || [];
    const periodExpenses = expenses.filter(e => 
      e.expenseDate >= startDate && e.expenseDate <= endDate
    );

    // Calculate summary statistics
    const totalExpenses = periodExpenses.length;
    const totalAmount = periodExpenses.reduce((sum, e) => sum + e.amount, 0);
    const averageExpenseAmount = totalAmount / totalExpenses || 0;

    // Top expense categories
    const categoryTotals = new Map<string, number>();
    periodExpenses.forEach(e => {
      const current = categoryTotals.get(e.expenseType) || 0;
      categoryTotals.set(e.expenseType, current + e.amount);
    });

    const topExpenseCategories = Array.from(categoryTotals.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        percentage: (amount / totalAmount) * 100
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    // Top destinations
    const destinationTotals = new Map<string, { amount: number; count: number }>();
    periodExpenses.forEach(e => {
      const location = `${e.location.city}, ${e.location.country}`;
      const current = destinationTotals.get(location) || { amount: 0, count: 0 };
      destinationTotals.set(location, {
        amount: current.amount + e.amount,
        count: current.count + 1
      });
    });

    const topDestinations = Array.from(destinationTotals.entries())
      .map(([location, data]) => ({
        location,
        tripCount: data.count,
        totalAmount: data.amount
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 5);

    // Top spenders
    const employeeTotals = new Map<string, { amount: number; count: number }>();
    periodExpenses.forEach(e => {
      const current = employeeTotals.get(e.employeeId) || { amount: 0, count: 0 };
      employeeTotals.set(e.employeeId, {
        amount: current.amount + e.amount,
        count: current.count + 1
      });
    });

    const topSpenders = Array.from(employeeTotals.entries())
      .map(([employeeId, data]) => ({
        employeeId,
        employeeName: `Employee ${employeeId}`, // Mock name
        totalAmount: data.amount,
        expenseCount: data.count
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount)
      .slice(0, 5);

    // Monthly trends
    const monthlyTotals = new Map<string, { amount: number; count: number }>();
    periodExpenses.forEach(e => {
      const month = e.expenseDate.toISOString().substring(0, 7); // YYYY-MM
      const current = monthlyTotals.get(month) || { amount: 0, count: 0 };
      monthlyTotals.set(month, {
        amount: current.amount + e.amount,
        count: current.count + 1
      });
    });

    const monthlySpending = Array.from(monthlyTotals.entries())
      .map(([month, data]) => ({
        month,
        amount: data.amount,
        expenseCount: data.count
      }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Category trends (simplified)
    const categoryTrends = topExpenseCategories.map(cat => ({
      category: cat.category,
      trend: 'STABLE' as const, // Simplified for demo
      changePercentage: Math.random() * 20 - 10 // Random change for demo
    }));

    // Compliance metrics
    const compliantExpenses = periodExpenses.filter(e => e.policyCompliance.isCompliant);
    const overallComplianceRate = (compliantExpenses.length / totalExpenses) * 100 || 0;

    const violationTotals = new Map<string, { count: number; amount: number }>();
    periodExpenses.forEach(e => {
      if (e.policyCompliance.violations) {
        e.policyCompliance.violations.forEach(v => {
          const current = violationTotals.get(v.rule) || { count: 0, amount: 0 };
          violationTotals.set(v.rule, {
            count: current.count + 1,
            amount: current.amount + e.amount
          });
        });
      }
    });

    const violationsByType = Array.from(violationTotals.entries())
      .map(([violationType, data]) => ({
        violationType,
        count: data.count,
        totalAmount: data.amount
      }));

    // Per diem utilization
    const perDiemExpenses = periodExpenses.filter(e => e.perDiemInfo?.isPerDiem);
    const totalPerDiemSavings = perDiemExpenses.reduce((sum, e) => {
      const savings = (e.perDiemInfo?.perDiemAmount || 0) - (e.perDiemInfo?.actualAmount || 0);
      return sum + Math.max(0, savings);
    }, 0);

    const perDiemUtilization = {
      averageUtilization: 75, // Mock data
      totalSavings: totalPerDiemSavings,
      utilizationByCategory: {
        meals: 80,
        lodging: 70,
        incidentals: 60
      }
    };

    // Cost optimization recommendations
    const recommendations = [
      {
        type: 'POLICY_ADJUSTMENT' as const,
        description: 'Consider adjusting meal per diem rates based on utilization patterns',
        estimatedSavings: totalAmount * 0.05,
        priority: 'MEDIUM' as const
      },
      {
        type: 'BOOKING_OPTIMIZATION' as const,
        description: 'Implement advance booking requirements to reduce lodging costs',
        estimatedSavings: totalAmount * 0.08,
        priority: 'HIGH' as const
      }
    ];

    return {
      organizationId,
      period: { startDate, endDate },
      summary: {
        totalExpenses,
        totalAmount,
        averageExpenseAmount,
        topExpenseCategories,
        topDestinations,
        topSpenders
      },
      trends: {
        monthlySpending,
        categoryTrends
      },
      compliance: {
        overallComplianceRate,
        violationsByType,
        perDiemUtilization
      },
      costOptimization: {
        potentialSavings: recommendations.reduce((sum, r) => sum + r.estimatedSavings, 0),
        recommendations
      }
    };
  }

  async getTravelExpenses(
    organizationId: string,
    filters: {
      employeeId?: string;
      tripId?: string;
      expenseType?: string;
      startDate?: Date;
      endDate?: Date;
      isCompliant?: boolean;
    } = {}
  ): Promise<TravelExpense[]> {
    let expenses = this.travelExpenses.get(organizationId) || [];

    // Apply filters
    if (filters.employeeId) {
      expenses = expenses.filter(e => e.employeeId === filters.employeeId);
    }

    if (filters.tripId) {
      expenses = expenses.filter(e => e.tripId === filters.tripId);
    }

    if (filters.expenseType) {
      expenses = expenses.filter(e => e.expenseType === filters.expenseType);
    }

    if (filters.startDate) {
      expenses = expenses.filter(e => e.expenseDate >= filters.startDate!);
    }

    if (filters.endDate) {
      expenses = expenses.filter(e => e.expenseDate <= filters.endDate!);
    }

    if (filters.isCompliant !== undefined) {
      expenses = expenses.filter(e => e.policyCompliance.isCompliant === filters.isCompliant);
    }

    return expenses.sort((a, b) => b.expenseDate.getTime() - a.expenseDate.getTime());
  }

  async getTravelTrips(
    organizationId: string,
    filters: {
      employeeId?: string;
      status?: string;
      startDate?: Date;
      endDate?: Date;
    } = {}
  ): Promise<TravelTrip[]> {
    let trips = this.travelTrips.get(organizationId) || [];

    // Apply filters
    if (filters.employeeId) {
      trips = trips.filter(t => t.employeeId === filters.employeeId);
    }

    if (filters.status) {
      trips = trips.filter(t => t.status === filters.status);
    }

    if (filters.startDate) {
      trips = trips.filter(t => t.startDate >= filters.startDate!);
    }

    if (filters.endDate) {
      trips = trips.filter(t => t.endDate <= filters.endDate!);
    }

    return trips.sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
  }

  private async validateExpenseData(expenseData: Partial<TravelExpense>): Promise<void> {
    if (!expenseData.expenseType) {
      throw new Error('Expense type is required');
    }

    if (!expenseData.amount || expenseData.amount <= 0) {
      throw new Error('Amount must be positive');
    }

    if (expenseData.amount > 10000) {
      throw new Error('Amount seems unusually high (>$10,000). Please verify.');
    }

    if (!expenseData.currency) {
      throw new Error('Currency is required');
    }

    if (!expenseData.expenseDate) {
      throw new Error('Expense date is required');
    }

    if (!expenseData.location) {
      throw new Error('Location is required');
    }

    if (!expenseData.description || expenseData.description.trim().length === 0) {
      throw new Error('Description is required');
    }
  }

  private async validateTripData(tripData: Partial<TravelTrip>): Promise<void> {
    if (!tripData.tripName || tripData.tripName.trim().length === 0) {
      throw new Error('Trip name is required');
    }

    if (!tripData.purpose || tripData.purpose.trim().length === 0) {
      throw new Error('Trip purpose is required');
    }

    if (!tripData.destination) {
      throw new Error('Destination is required');
    }

    if (!tripData.startDate || !tripData.endDate) {
      throw new Error('Start date and end date are required');
    }

    if (tripData.startDate >= tripData.endDate) {
      throw new Error('End date must be after start date');
    }

    const tripDuration = Math.ceil((tripData.endDate.getTime() - tripData.startDate.getTime()) / (1000 * 60 * 60 * 24));
    if (tripDuration > 365) {
      throw new Error('Trip duration cannot exceed 365 days');
    }
  }

  private async getPerDiemRates(
    organizationId: string,
    location: { city: string; state?: string; country: string }
  ): Promise<PerDiemRate | null> {
    const rates = this.perDiemRates.get(organizationId) || [];
    
    // Find most specific match
    const exactMatch = rates.find(r => 
      r.location.city === location.city &&
      r.location.state === location.state &&
      r.location.country === location.country
    );

    if (exactMatch) return exactMatch;

    // Try country match
    const countryMatch = rates.find(r => 
      !r.location.city &&
      !r.location.state &&
      r.location.country === location.country
    );

    return countryMatch || null;
  }

  private async getTravelPolicy(organizationId: string): Promise<TravelPolicy | null> {
    const policies = this.travelPolicies.get(organizationId) || [];
    return policies.find(p => p.isActive) || null;
  }

  private async updateTripExpenses(tripId: string, organizationId: string): Promise<void> {
    const trips = this.travelTrips.get(organizationId) || [];
    const trip = trips.find(t => t.id === tripId);
    
    if (trip) {
      const expenses = this.travelExpenses.get(organizationId) || [];
      const tripExpenses = expenses.filter(e => e.tripId === tripId);
      
      trip.expenses = tripExpenses.map(e => e.id);
      
      // Update actual expenses
      const breakdown = {
        meals: 0,
        lodging: 0,
        transportation: 0,
        incidentals: 0,
        other: 0
      };

      tripExpenses.forEach(e => {
        switch (e.expenseType) {
          case 'MEALS':
            breakdown.meals += e.amount;
            break;
          case 'LODGING':
            breakdown.lodging += e.amount;
            break;
          case 'TRANSPORTATION':
            breakdown.transportation += e.amount;
            break;
          case 'INCIDENTALS':
            breakdown.incidentals += e.amount;
            break;
          default:
            breakdown.other += e.amount;
        }
      });

      trip.actualExpenses = {
        totalAmount: Object.values(breakdown).reduce((sum, amount) => sum + amount, 0),
        currency: tripExpenses[0]?.currency || 'USD',
        breakdown
      };

      trip.updatedAt = new Date();
    }
  }

  private initializeDefaultData(): void {
    // Initialize default per diem rates
    const defaultPerDiemRates: PerDiemRate[] = [
      {
        id: 'perdiem-us-standard',
        organizationId: 'org-123',
        location: {
          country: 'United States'
        },
        rates: {
          meals: 59,
          lodging: 96,
          incidentals: 5,
          total: 160
        },
        currency: 'USD',
        effectiveDate: new Date('2024-01-01'),
        source: 'GSA',
        rateType: 'STANDARD',
        metadata: {
          lastUpdated: new Date('2024-01-01'),
          updateSource: 'GSA Website',
          notes: 'Standard CONUS per diem rates'
        }
      },
      {
        id: 'perdiem-nyc',
        organizationId: 'org-123',
        location: {
          city: 'New York',
          state: 'NY',
          country: 'United States'
        },
        rates: {
          meals: 79,
          lodging: 308,
          incidentals: 5,
          total: 392
        },
        currency: 'USD',
        effectiveDate: new Date('2024-01-01'),
        source: 'GSA',
        rateType: 'HIGH_COST',
        metadata: {
          lastUpdated: new Date('2024-01-01'),
          updateSource: 'GSA Website',
          notes: 'High-cost area rates for NYC'
        }
      }
    ];

    this.perDiemRates.set('org-123', defaultPerDiemRates);

    // Initialize default travel policy
    const defaultPolicy: TravelPolicy = {
      id: 'policy-standard',
      organizationId: 'org-123',
      name: 'Standard Travel Policy',
      description: 'Default travel policy for all employees',
      isActive: true,
      effectiveDate: new Date('2024-01-01'),
      rules: {
        meals: {
          maxPerMeal: 75,
          maxPerDay: 200,
          requiresReceipt: true,
          receiptThreshold: 25,
          allowedCategories: ['Restaurant', 'Fast Food', 'Grocery'],
          alcoholPolicy: 'LIMITED',
          alcoholLimit: 50
        },
        lodging: {
          maxPerNight: 300,
          requiresReceipt: true,
          allowedTypes: ['HOTEL', 'EXTENDED_STAY'],
          advanceBookingRequired: true,
          advanceBookingDays: 7
        },
        transportation: {
          preferredMethods: ['FLIGHT', 'TRAIN', 'CAR_RENTAL'],
          flightClass: 'ECONOMY',
          advanceBookingRequired: true,
          advanceBookingDays: 14,
          mileageRate: 0.67
        },
        incidentals: {
          maxPerDay: 50,
          allowedCategories: ['Communication', 'Laundry', 'Tips'],
          requiresJustification: true
        },
        general: {
          requiresPreApproval: true,
          preApprovalThreshold: 1000,
          maxTripDuration: 30,
          internationalTravelApproval: true,
          receiptRetentionDays: 2555 // 7 years
        }
      },
      approvalMatrix: [
        {
          condition: {
            amountRange: { min: 0, max: 500 }
          },
          approvers: [
            { role: 'MANAGER', level: 1, required: true }
          ]
        },
        {
          condition: {
            amountRange: { min: 500, max: 2000 }
          },
          approvers: [
            { role: 'MANAGER', level: 1, required: true },
            { role: 'DIRECTOR', level: 2, required: true }
          ]
        }
      ],
      violations: {
        autoReject: ['MEALS_ALCOHOL_EXCEEDED'],
        requiresJustification: ['MEALS_DAILY_LIMIT', 'LODGING_NIGHTLY_LIMIT'],
        flagForReview: ['INCIDENTALS_DAILY_LIMIT', 'TRANSPORTATION_CLASS_UPGRADE']
      },
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01')
    };

    this.travelPolicies.set('org-123', [defaultPolicy]);
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
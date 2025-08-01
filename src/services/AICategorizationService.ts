import { EntityManager } from '@mikro-orm/core';
import { ExpenseCategorizationService, CategorizationRequest, CategorizationResult } from './ExpenseCategorizationService';
import { MLModelService, ExpenseFeatures, ModelPrediction } from './MLModelService';
import { AuditLogService } from './AuditLogService';

export interface AnomalyDetectionResult {
  isAnomaly: boolean;
  anomalyScore: number; // 0-100, higher = more anomalous
  anomalyType: 'AMOUNT' | 'MERCHANT' | 'CATEGORY' | 'TIMING' | 'PATTERN' | 'MULTIPLE';
  reasons: string[];
  confidence: number;
  recommendations: string[];
  similarExpenses: Array<{
    expenseId: string;
    merchantName: string;
    amount: number;
    categoryId: string;
    similarity: number;
  }>;
}

export interface CategorySuggestion {
  categoryId: string;
  categoryName: string;
  confidence: number;
  reasoning: string[];
  source: 'ML_MODEL' | 'RULE_BASED' | 'HISTORICAL' | 'SIMILAR_EXPENSES';
  metadata?: Record<string, any>;
}

export interface PredictionContext {
  employeeHistory: {
    commonCategories: string[];
    averageAmount: number;
    preferredMerchants: string[];
    spendingPatterns: Record<string, number>;
  };
  organizationPatterns: {
    categoryDistribution: Record<string, number>;
    merchantCategoryMapping: Record<string, string>;
    seasonalTrends: Record<string, number>;
  };
  realtimeFactors: {
    timeOfDay: number;
    dayOfWeek: number;
    isBusinessHours: boolean;
    isWeekend: boolean;
  };
}

export class AICategorizationService {
  private categorizationService: ExpenseCategorizationService;
  private mlModelService: MLModelService;
  private auditLogService: AuditLogService;
  private predictionCache: Map<string, CategorySuggestion[]> = new Map();
  private anomalyCache: Map<string, AnomalyDetectionResult> = new Map();

  constructor(private em: EntityManager) {
    this.categorizationService = new ExpenseCategorizationService(em);
    this.mlModelService = new MLModelService(em);
    this.auditLogService = new AuditLogService(em);
  }

  async predictCategoryWithContext(
    request: CategorizationRequest,
    includeAnomalyDetection: boolean = true
  ): Promise<{
    suggestions: CategorySuggestion[];
    anomalyResult?: AnomalyDetectionResult;
    context: PredictionContext;
    processingTime: number;
  }> {
    const startTime = Date.now();

    try {
      // Build prediction context
      const context = await this.buildPredictionContext(request);

      // Get category suggestions from multiple sources
      const suggestions = await this.generateCategorySuggestions(request, context);

      // Perform anomaly detection if requested
      let anomalyResult: AnomalyDetectionResult | undefined;
      if (includeAnomalyDetection) {
        anomalyResult = await this.detectAnomalies(request, context, suggestions);
      }

      const processingTime = Date.now() - startTime;

      // Log prediction with context
      await this.auditLogService.logAction({
        organizationId: request.organizationId,
        userId: 'system',
        userEmail: '',
        action: 'AI_CATEGORY_PREDICTION',
        resource: 'EXPENSE',
        resourceId: request.expenseId,
        details: {
          merchantName: request.merchantName,
          amount: request.amount,
          suggestionsCount: suggestions.length,
          topSuggestion: suggestions[0]?.categoryName,
          topConfidence: suggestions[0]?.confidence,
          hasAnomaly: anomalyResult?.isAnomaly,
          anomalyScore: anomalyResult?.anomalyScore,
          processingTime
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: anomalyResult?.isAnomaly ? 'MEDIUM' : 'LOW',
        category: 'AI_PREDICTION',
        success: true
      });

      return {
        suggestions,
        anomalyResult,
        context,
        processingTime
      };

    } catch (error) {
      const processingTime = Date.now() - startTime;

      await this.auditLogService.logAction({
        organizationId: request.organizationId,
        userId: 'system',
        userEmail: '',
        action: 'AI_PREDICTION_FAILED',
        resource: 'EXPENSE',
        resourceId: request.expenseId,
        details: {
          error: error.message,
          processingTime
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'AI_PREDICTION',
        success: false
      });

      throw error;
    }
  }

  async detectAnomalies(
    request: CategorizationRequest,
    context: PredictionContext,
    suggestions: CategorySuggestion[]
  ): Promise<AnomalyDetectionResult> {
    const cacheKey = this.generateAnomalyCacheKey(request);
    const cached = this.anomalyCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const anomalies: Array<{ type: AnomalyDetectionResult['anomalyType']; score: number; reason: string }> = [];

    // Amount-based anomaly detection
    const amountAnomaly = await this.detectAmountAnomaly(request, context);
    if (amountAnomaly.score > 0) {
      anomalies.push(amountAnomaly);
    }

    // Merchant-based anomaly detection
    const merchantAnomaly = await this.detectMerchantAnomaly(request, context);
    if (merchantAnomaly.score > 0) {
      anomalies.push(merchantAnomaly);
    }

    // Category prediction anomaly
    const categoryAnomaly = await this.detectCategoryAnomaly(request, suggestions, context);
    if (categoryAnomaly.score > 0) {
      anomalies.push(categoryAnomaly);
    }

    // Timing-based anomaly detection
    const timingAnomaly = await this.detectTimingAnomaly(request, context);
    if (timingAnomaly.score > 0) {
      anomalies.push(timingAnomaly);
    }

    // Pattern-based anomaly detection
    const patternAnomaly = await this.detectPatternAnomaly(request, context);
    if (patternAnomaly.score > 0) {
      anomalies.push(patternAnomaly);
    }

    // Calculate overall anomaly score
    const maxScore = Math.max(...anomalies.map(a => a.score), 0);
    const avgScore = anomalies.length > 0 ? anomalies.reduce((sum, a) => sum + a.score, 0) / anomalies.length : 0;
    const anomalyScore = Math.min(100, (maxScore * 0.7) + (avgScore * 0.3));

    const isAnomaly = anomalyScore > 60; // Threshold for anomaly detection
    const anomalyType = anomalies.length > 1 ? 'MULTIPLE' : (anomalies[0]?.type || 'PATTERN');

    // Find similar expenses for context
    const similarExpenses = await this.findSimilarExpenses(request);

    // Generate recommendations
    const recommendations = this.generateAnomalyRecommendations(anomalies, request);

    const result: AnomalyDetectionResult = {
      isAnomaly,
      anomalyScore,
      anomalyType,
      reasons: anomalies.map(a => a.reason),
      confidence: Math.min(100, anomalyScore * 1.2),
      recommendations,
      similarExpenses
    };

    // Cache result
    this.anomalyCache.set(cacheKey, result);

    return result;
  }

  async generateCategorySuggestions(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<CategorySuggestion[]> {
    const cacheKey = this.generatePredictionCacheKey(request);
    const cached = this.predictionCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const suggestions: CategorySuggestion[] = [];

    // 1. ML Model predictions
    try {
      const features = await this.extractFeaturesWithContext(request, context);
      const mlPrediction = await this.mlModelService.predictCategory(features, request.organizationId);
      
      suggestions.push({
        categoryId: mlPrediction.categoryId,
        categoryName: mlPrediction.categoryName,
        confidence: mlPrediction.confidence,
        reasoning: mlPrediction.reasoning,
        source: 'ML_MODEL',
        metadata: { probability: mlPrediction.probability }
      });

      // Add alternative ML predictions
      mlPrediction.alternativePredictions.forEach(alt => {
        suggestions.push({
          categoryId: alt.categoryId,
          categoryName: alt.categoryName,
          confidence: alt.confidence,
          reasoning: ['Alternative ML prediction'],
          source: 'ML_MODEL',
          metadata: { probability: alt.probability, isAlternative: true }
        });
      });
    } catch (error) {
      console.warn('ML prediction failed:', error.message);
    }

    // 2. Rule-based suggestions
    const ruleBasedSuggestions = await this.generateRuleBasedSuggestions(request, context);
    suggestions.push(...ruleBasedSuggestions);

    // 3. Historical pattern suggestions
    const historicalSuggestions = await this.generateHistoricalSuggestions(request, context);
    suggestions.push(...historicalSuggestions);

    // 4. Similar expense suggestions
    const similarExpenseSuggestions = await this.generateSimilarExpenseSuggestions(request, context);
    suggestions.push(...similarExpenseSuggestions);

    // Deduplicate and rank suggestions
    const uniqueSuggestions = this.deduplicateAndRankSuggestions(suggestions);

    // Cache result
    this.predictionCache.set(cacheKey, uniqueSuggestions);

    return uniqueSuggestions;
  }

  private async buildPredictionContext(request: CategorizationRequest): Promise<PredictionContext> {
    // Get employee history
    const employeeHistory = await this.getEmployeeHistory(request.employeeId, request.organizationId);
    
    // Get organization patterns
    const organizationPatterns = await this.getOrganizationPatterns(request.organizationId);
    
    // Calculate real-time factors
    const expenseDate = new Date(request.expenseDate);
    const realtimeFactors = {
      timeOfDay: expenseDate.getHours(),
      dayOfWeek: expenseDate.getDay(),
      isBusinessHours: expenseDate.getHours() >= 9 && expenseDate.getHours() <= 17,
      isWeekend: expenseDate.getDay() === 0 || expenseDate.getDay() === 6
    };

    return {
      employeeHistory,
      organizationPatterns,
      realtimeFactors
    };
  }

  private async extractFeaturesWithContext(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<ExpenseFeatures> {
    const expenseDate = new Date(request.expenseDate);
    
    return {
      merchantName: request.merchantName,
      description: request.description,
      amount: request.amount,
      normalizedAmount: request.amount / (context.employeeHistory.averageAmount || 1),
      dayOfWeek: expenseDate.getDay(),
      hourOfDay: expenseDate.getHours(),
      monthOfYear: expenseDate.getMonth() + 1,
      isWeekend: context.realtimeFactors.isWeekend,
      isBusinessHours: context.realtimeFactors.isBusinessHours,
      paymentMethod: request.paymentMethod,
      merchantNameTokens: this.tokenize(request.merchantName),
      descriptionTokens: this.tokenize(request.description),
      amountBucket: this.getAmountBucket(request.amount, context.employeeHistory.averageAmount),
      employeeHistoricalCategories: context.employeeHistory.commonCategories,
      merchantHistoricalCategory: context.organizationPatterns.merchantCategoryMapping[request.merchantName]
    };
  }

  private async generateRuleBasedSuggestions(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<CategorySuggestion[]> {
    const suggestions: CategorySuggestion[] = [];
    const merchantLower = request.merchantName.toLowerCase();

    // Merchant name patterns
    const merchantRules = [
      { patterns: ['starbucks', 'coffee', 'cafe'], category: 'meals', confidence: 85 },
      { patterns: ['uber', 'lyft', 'taxi'], category: 'travel', confidence: 90 },
      { patterns: ['hotel', 'marriott', 'hilton'], category: 'accommodation', confidence: 95 },
      { patterns: ['staples', 'office', 'depot'], category: 'office_supplies', confidence: 80 },
      { patterns: ['gas', 'shell', 'exxon'], category: 'travel', confidence: 85 },
      { patterns: ['amazon', 'walmart', 'target'], category: 'office_supplies', confidence: 70 }
    ];

    merchantRules.forEach(rule => {
      if (rule.patterns.some(pattern => merchantLower.includes(pattern))) {
        suggestions.push({
          categoryId: rule.category,
          categoryName: this.getCategoryName(rule.category),
          confidence: rule.confidence,
          reasoning: [`Merchant name pattern matches ${rule.category} category`],
          source: 'RULE_BASED',
          metadata: { matchedPattern: rule.patterns.find(p => merchantLower.includes(p)) }
        });
      }
    });

    // Amount-based rules
    if (request.amount > 1000) {
      suggestions.push({
        categoryId: 'equipment',
        categoryName: 'Equipment & Hardware',
        confidence: 60,
        reasoning: ['High amount suggests equipment purchase'],
        source: 'RULE_BASED',
        metadata: { rule: 'high_amount' }
      });
    }

    // Time-based rules
    const hour = context.realtimeFactors.timeOfDay;
    if ((hour >= 11 && hour <= 14) || (hour >= 17 && hour <= 21)) {
      suggestions.push({
        categoryId: 'meals',
        categoryName: 'Meals & Entertainment',
        confidence: 70,
        reasoning: ['Time of day suggests meal expense'],
        source: 'RULE_BASED',
        metadata: { rule: 'meal_time', hour }
      });
    }

    return suggestions;
  }

  private async generateHistoricalSuggestions(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<CategorySuggestion[]> {
    const suggestions: CategorySuggestion[] = [];

    // Employee's most common categories
    context.employeeHistory.commonCategories.slice(0, 3).forEach((categoryId, index) => {
      const confidence = 80 - (index * 10); // Decreasing confidence
      suggestions.push({
        categoryId,
        categoryName: this.getCategoryName(categoryId),
        confidence,
        reasoning: [`Employee frequently uses this category`],
        source: 'HISTORICAL',
        metadata: { rank: index + 1, source: 'employee_history' }
      });
    });

    // Organization's merchant-category mapping
    const historicalCategory = context.organizationPatterns.merchantCategoryMapping[request.merchantName];
    if (historicalCategory) {
      suggestions.push({
        categoryId: historicalCategory,
        categoryName: this.getCategoryName(historicalCategory),
        confidence: 85,
        reasoning: [`Organization has previously categorized this merchant as ${this.getCategoryName(historicalCategory)}`],
        source: 'HISTORICAL',
        metadata: { source: 'organization_history' }
      });
    }

    return suggestions;
  }

  private async generateSimilarExpenseSuggestions(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<CategorySuggestion[]> {
    const suggestions: CategorySuggestion[] = [];
    const similarExpenses = await this.findSimilarExpenses(request);

    if (similarExpenses.length > 0) {
      // Group by category and calculate confidence
      const categoryGroups = new Map<string, { count: number; avgSimilarity: number }>();
      
      similarExpenses.forEach(expense => {
        if (!categoryGroups.has(expense.categoryId)) {
          categoryGroups.set(expense.categoryId, { count: 0, avgSimilarity: 0 });
        }
        const group = categoryGroups.get(expense.categoryId)!;
        group.count++;
        group.avgSimilarity = (group.avgSimilarity * (group.count - 1) + expense.similarity) / group.count;
      });

      // Convert to suggestions
      Array.from(categoryGroups.entries()).forEach(([categoryId, data]) => {
        const confidence = Math.min(90, data.avgSimilarity * 100 * (data.count / similarExpenses.length));
        suggestions.push({
          categoryId,
          categoryName: this.getCategoryName(categoryId),
          confidence,
          reasoning: [`${data.count} similar expenses were categorized as ${this.getCategoryName(categoryId)}`],
          source: 'SIMILAR_EXPENSES',
          metadata: { 
            similarCount: data.count,
            avgSimilarity: data.avgSimilarity,
            totalSimilar: similarExpenses.length
          }
        });
      });
    }

    return suggestions;
  }

  private deduplicateAndRankSuggestions(suggestions: CategorySuggestion[]): CategorySuggestion[] {
    // Group by category ID
    const categoryMap = new Map<string, CategorySuggestion[]>();
    
    suggestions.forEach(suggestion => {
      if (!categoryMap.has(suggestion.categoryId)) {
        categoryMap.set(suggestion.categoryId, []);
      }
      categoryMap.get(suggestion.categoryId)!.push(suggestion);
    });

    // Combine suggestions for same category
    const combinedSuggestions: CategorySuggestion[] = [];
    
    categoryMap.forEach((categorySuggestions, categoryId) => {
      if (categorySuggestions.length === 1) {
        combinedSuggestions.push(categorySuggestions[0]);
      } else {
        // Combine multiple suggestions for same category
        const weights = { ML_MODEL: 0.4, RULE_BASED: 0.3, HISTORICAL: 0.2, SIMILAR_EXPENSES: 0.1 };
        let weightedConfidence = 0;
        let totalWeight = 0;
        const allReasons: string[] = [];
        const allMetadata: Record<string, any> = {};

        categorySuggestions.forEach(suggestion => {
          const weight = weights[suggestion.source] || 0.1;
          weightedConfidence += suggestion.confidence * weight;
          totalWeight += weight;
          allReasons.push(...suggestion.reasoning);
          Object.assign(allMetadata, suggestion.metadata || {});
        });

        combinedSuggestions.push({
          categoryId,
          categoryName: categorySuggestions[0].categoryName,
          confidence: Math.min(100, weightedConfidence / totalWeight * 1.1), // Slight boost for multiple sources
          reasoning: [...new Set(allReasons)], // Remove duplicates
          source: categorySuggestions[0].source, // Primary source
          metadata: { ...allMetadata, combinedSources: categorySuggestions.map(s => s.source) }
        });
      }
    });

    // Sort by confidence and return top suggestions
    return combinedSuggestions
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 5);
  }

  // Anomaly detection methods
  private async detectAmountAnomaly(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<{ type: 'AMOUNT'; score: number; reason: string }> {
    const employeeAvg = context.employeeHistory.averageAmount;
    const ratio = request.amount / employeeAvg;
    
    let score = 0;
    let reason = '';

    if (ratio > 10) {
      score = 90;
      reason = `Amount $${request.amount} is ${ratio.toFixed(1)}x higher than employee's average of $${employeeAvg}`;
    } else if (ratio > 5) {
      score = 70;
      reason = `Amount $${request.amount} is significantly higher than usual for this employee`;
    } else if (ratio < 0.1) {
      score = 60;
      reason = `Amount $${request.amount} is unusually low for this employee`;
    }

    return { type: 'AMOUNT', score, reason };
  }

  private async detectMerchantAnomaly(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<{ type: 'MERCHANT'; score: number; reason: string }> {
    const isKnownMerchant = context.employeeHistory.preferredMerchants.includes(request.merchantName);
    const isOrgKnownMerchant = Object.keys(context.organizationPatterns.merchantCategoryMapping).includes(request.merchantName);
    
    let score = 0;
    let reason = '';

    if (!isKnownMerchant && !isOrgKnownMerchant) {
      score = 50;
      reason = `New merchant "${request.merchantName}" not seen before by employee or organization`;
    }

    // Check for suspicious merchant patterns
    const suspiciousPatterns = ['cash advance', 'atm', 'casino', 'lottery'];
    if (suspiciousPatterns.some(pattern => request.merchantName.toLowerCase().includes(pattern))) {
      score = 80;
      reason = `Merchant "${request.merchantName}" matches suspicious spending pattern`;
    }

    return { type: 'MERCHANT', score, reason };
  }

  private async detectCategoryAnomaly(
    request: CategorizationRequest,
    suggestions: CategorySuggestion[],
    context: PredictionContext
  ): Promise<{ type: 'CATEGORY'; score: number; reason: string }> {
    let score = 0;
    let reason = '';

    if (suggestions.length === 0) {
      score = 70;
      reason = 'No category suggestions could be generated for this expense';
    } else {
      const topSuggestion = suggestions[0];
      if (topSuggestion.confidence < 50) {
        score = 60;
        reason = `Low confidence (${topSuggestion.confidence}%) in category prediction`;
      }

      // Check if suggested category is unusual for this employee
      if (!context.employeeHistory.commonCategories.includes(topSuggestion.categoryId)) {
        score = Math.max(score, 40);
        reason = `Suggested category "${topSuggestion.categoryName}" is unusual for this employee`;
      }
    }

    return { type: 'CATEGORY', score, reason };
  }

  private async detectTimingAnomaly(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<{ type: 'TIMING'; score: number; reason: string }> {
    let score = 0;
    let reason = '';

    const hour = context.realtimeFactors.timeOfDay;
    const isWeekend = context.realtimeFactors.isWeekend;

    // Very late night expenses
    if (hour >= 23 || hour <= 5) {
      score = 60;
      reason = `Expense occurred at unusual time: ${hour}:00`;
    }

    // Weekend business expenses
    if (isWeekend && request.amount > 100) {
      score = Math.max(score, 40);
      reason = `Large expense ($${request.amount}) occurred on weekend`;
    }

    return { type: 'TIMING', score, reason };
  }

  private async detectPatternAnomaly(
    request: CategorizationRequest,
    context: PredictionContext
  ): Promise<{ type: 'PATTERN'; score: number; reason: string }> {
    let score = 0;
    let reason = '';

    // Check for rapid successive expenses
    const recentExpenses = await this.getRecentExpenses(request.employeeId, request.organizationId, 24); // Last 24 hours
    const sameAmountExpenses = recentExpenses.filter(exp => Math.abs(exp.amount - request.amount) < 0.01);
    
    if (sameAmountExpenses.length >= 3) {
      score = 80;
      reason = `Multiple expenses of same amount ($${request.amount}) in last 24 hours`;
    }

    // Check for round number amounts (potential manual entry errors)
    if (request.amount % 10 === 0 && request.amount >= 100) {
      score = Math.max(score, 30);
      reason = `Round number amount ($${request.amount}) may indicate manual entry`;
    }

    return { type: 'PATTERN', score, reason };
  }

  private generateAnomalyRecommendations(
    anomalies: Array<{ type: AnomalyDetectionResult['anomalyType']; score: number; reason: string }>,
    request: CategorizationRequest
  ): string[] {
    const recommendations: string[] = [];

    anomalies.forEach(anomaly => {
      switch (anomaly.type) {
        case 'AMOUNT':
          recommendations.push('Verify the expense amount is correct');
          recommendations.push('Check if this is a legitimate business expense');
          break;
        case 'MERCHANT':
          recommendations.push('Verify merchant name and business purpose');
          recommendations.push('Ensure this is an approved vendor');
          break;
        case 'CATEGORY':
          recommendations.push('Review category suggestion carefully');
          recommendations.push('Consider manual categorization');
          break;
        case 'TIMING':
          recommendations.push('Verify the expense date and time');
          recommendations.push('Confirm business justification for timing');
          break;
        case 'PATTERN':
          recommendations.push('Check for duplicate expenses');
          recommendations.push('Verify expense details are accurate');
          break;
      }
    });

    // Add general recommendations
    if (anomalies.length > 0) {
      recommendations.push('Consider requiring manager approval');
      recommendations.push('Request additional documentation');
    }

    return [...new Set(recommendations)]; // Remove duplicates
  }

  private async findSimilarExpenses(request: CategorizationRequest): Promise<Array<{
    expenseId: string;
    merchantName: string;
    amount: number;
    categoryId: string;
    similarity: number;
  }>> {
    // Find expenses with similar characteristics
    const expenses = await this.em.find('Expense', {
      organizationId: request.organizationId,
      categoryId: { $ne: null }
    }, {
      limit: 100,
      orderBy: { createdAt: 'DESC' }
    });

    const similarities = expenses.map(expense => ({
      expenseId: expense.id,
      merchantName: expense.merchantName || '',
      amount: expense.baseAmount,
      categoryId: expense.categoryId,
      similarity: this.calculateExpenseSimilarity(request, expense)
    }));

    return similarities
      .filter(s => s.similarity > 0.3)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 10);
  }

  private calculateExpenseSimilarity(request: CategorizationRequest, expense: any): number {
    let similarity = 0;

    // Merchant name similarity
    const merchantSimilarity = this.calculateStringSimilarity(
      request.merchantName.toLowerCase(),
      (expense.merchantName || '').toLowerCase()
    );
    similarity += merchantSimilarity * 0.4;

    // Amount similarity (normalized)
    const amountRatio = Math.min(request.amount, expense.baseAmount) / Math.max(request.amount, expense.baseAmount);
    similarity += amountRatio * 0.3;

    // Description similarity
    const descriptionSimilarity = this.calculateStringSimilarity(
      request.description.toLowerCase(),
      (expense.description || '').toLowerCase()
    );
    similarity += descriptionSimilarity * 0.2;

    // Payment method similarity
    if (request.paymentMethod === expense.paymentMethod) {
      similarity += 0.1;
    }

    return Math.min(1, similarity);
  }

  private calculateStringSimilarity(str1: string, str2: string): number {
    if (str1 === str2) return 1;
    if (str1.length === 0 || str2.length === 0) return 0;

    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;
    
    if (longer.length === 0) return 1.0;
    
    const distance = this.levenshteinDistance(longer, shorter);
    return (longer.length - distance) / longer.length;
  }

  private levenshteinDistance(str1: string, str2: string): number {
    const matrix = [];
    
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }
    
    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    
    return matrix[str2.length][str1.length];
  }

  // Helper methods
  private async getEmployeeHistory(employeeId: string, organizationId: string): Promise<PredictionContext['employeeHistory']> {
    const expenses = await this.em.find('Expense', {
      employeeId,
      organizationId,
      categoryId: { $ne: null }
    }, {
      limit: 100,
      orderBy: { createdAt: 'DESC' }
    });

    const categoryFreq = new Map<string, number>();
    const merchantFreq = new Map<string, number>();
    let totalAmount = 0;

    expenses.forEach(expense => {
      // Category frequency
      categoryFreq.set(expense.categoryId, (categoryFreq.get(expense.categoryId) || 0) + 1);
      
      // Merchant frequency
      if (expense.merchantName) {
        merchantFreq.set(expense.merchantName, (merchantFreq.get(expense.merchantName) || 0) + 1);
      }
      
      totalAmount += expense.baseAmount;
    });

    const commonCategories = Array.from(categoryFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([categoryId]) => categoryId);

    const preferredMerchants = Array.from(merchantFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([merchantName]) => merchantName);

    const spendingPatterns: Record<string, number> = {};
    categoryFreq.forEach((count, categoryId) => {
      spendingPatterns[categoryId] = count / expenses.length;
    });

    return {
      commonCategories,
      averageAmount: expenses.length > 0 ? totalAmount / expenses.length : 0,
      preferredMerchants,
      spendingPatterns
    };
  }

  private async getOrganizationPatterns(organizationId: string): Promise<PredictionContext['organizationPatterns']> {
    const expenses = await this.em.find('Expense', {
      organizationId,
      categoryId: { $ne: null }
    }, {
      limit: 1000,
      orderBy: { createdAt: 'DESC' }
    });

    const categoryDist: Record<string, number> = {};
    const merchantCategoryMap: Record<string, string> = {};

    expenses.forEach(expense => {
      // Category distribution
      categoryDist[expense.categoryId] = (categoryDist[expense.categoryId] || 0) + 1;
      
      // Merchant-category mapping
      if (expense.merchantName && !merchantCategoryMap[expense.merchantName]) {
        merchantCategoryMap[expense.merchantName] = expense.categoryId;
      }
    });

    return {
      categoryDistribution: categoryDist,
      merchantCategoryMapping: merchantCategoryMap,
      seasonalTrends: {} // Would be calculated from historical data
    };
  }

  private async getRecentExpenses(employeeId: string, organizationId: string, hoursBack: number): Promise<any[]> {
    const cutoffDate = new Date(Date.now() - hoursBack * 60 * 60 * 1000);
    
    return await this.em.find('Expense', {
      employeeId,
      organizationId,
      createdAt: { $gte: cutoffDate }
    }, {
      orderBy: { createdAt: 'DESC' }
    });
  }

  private tokenize(text: string): string[] {
    return text.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(token => token.length > 2);
  }

  private getAmountBucket(amount: number, averageAmount: number): string {
    if (amount < averageAmount * 0.5) return 'LOW';
    if (amount < averageAmount * 2) return 'MEDIUM';
    return 'HIGH';
  }

  private getCategoryName(categoryId: string): string {
    const categoryNames: Record<string, string> = {
      'meals': 'Meals & Entertainment',
      'travel': 'Travel & Transportation',
      'accommodation': 'Accommodation',
      'office_supplies': 'Office Supplies',
      'equipment': 'Equipment & Hardware'
    };
    return categoryNames[categoryId] || categoryId;
  }

  private generatePredictionCacheKey(request: CategorizationRequest): string {
    return `pred-${request.organizationId}-${request.merchantName}-${request.amount}-${request.paymentMethod}`;
  }

  private generateAnomalyCacheKey(request: CategorizationRequest): string {
    return `anom-${request.organizationId}-${request.employeeId}-${request.merchantName}-${request.amount}`;
  }
}
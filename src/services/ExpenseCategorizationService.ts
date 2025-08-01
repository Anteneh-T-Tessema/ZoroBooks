import { EntityManager } from '@mikro-orm/core';
import { MLModelService, ExpenseFeatures, ModelPrediction } from './MLModelService';
import { ExpenseTrackingService } from './ExpenseTrackingService';
import { AuditLogService } from './AuditLogService';

export interface CategorizationRequest {
  expenseId: string;
  organizationId: string;
  merchantName: string;
  description: string;
  amount: number;
  expenseDate: Date;
  employeeId: string;
  paymentMethod: string;
  location?: {
    city?: string;
    state?: string;
    country?: string;
  };
}

export interface CategorizationResult {
  expenseId: string;
  predictions: ModelPrediction[];
  recommendedCategoryId: string;
  recommendedCategoryName: string;
  confidence: number;
  autoApplied: boolean;
  reasoning: string[];
  alternativeCategories: Array<{
    categoryId: string;
    categoryName: string;
    confidence: number;
    reason: string;
  }>;
  processingTime: number;
}

export interface CategorizationFeedback {
  expenseId: string;
  predictedCategoryId: string;
  actualCategoryId: string;
  userAction: 'ACCEPTED' | 'REJECTED' | 'MODIFIED';
  confidence: number;
  timestamp: Date;
}

export interface CategorizationAnalytics {
  totalCategorizations: number;
  autoAppliedCount: number;
  autoAppliedRate: number;
  averageConfidence: number;
  accuracyRate: number;
  categoryDistribution: Record<string, {
    count: number;
    averageConfidence: number;
    accuracyRate: number;
  }>;
  modelPerformance: {
    precision: number;
    recall: number;
    f1Score: number;
    lastTrainedAt: Date;
  };
  feedbackStats: {
    totalFeedback: number;
    acceptanceRate: number;
    rejectionRate: number;
    modificationRate: number;
  };
}

export class ExpenseCategorizationService {
  private mlModelService: MLModelService;
  private expenseTrackingService: ExpenseTrackingService;
  private auditLogService: AuditLogService;
  private categorizationCache: Map<string, CategorizationResult> = new Map();

  constructor(private em: EntityManager) {
    this.mlModelService = new MLModelService(em);
    this.expenseTrackingService = new ExpenseTrackingService(em);
    this.auditLogService = new AuditLogService(em);
  }

  async categorizeExpense(request: CategorizationRequest): Promise<CategorizationResult> {
    const startTime = Date.now();

    try {
      // Check cache first
      const cacheKey = this.generateCacheKey(request);
      const cachedResult = this.categorizationCache.get(cacheKey);
      if (cachedResult) {
        return cachedResult;
      }

      // Extract features from the expense
      const features = await this.extractExpenseFeatures(request);

      // Get ML model prediction
      const prediction = await this.mlModelService.predictCategory(features, request.organizationId);

      // Get rule-based suggestions as fallback
      const ruleBasedSuggestions = await this.getRuleBasedSuggestions(request);

      // Combine ML and rule-based predictions
      const combinedPredictions = await this.combinePredictions(prediction, ruleBasedSuggestions);

      // Determine if we should auto-apply the categorization
      const shouldAutoApply = await this.shouldAutoApplyCategorization(
        combinedPredictions[0],
        request.organizationId
      );

      const result: CategorizationResult = {
        expenseId: request.expenseId,
        predictions: combinedPredictions,
        recommendedCategoryId: combinedPredictions[0].categoryId,
        recommendedCategoryName: combinedPredictions[0].categoryName,
        confidence: combinedPredictions[0].confidence,
        autoApplied: shouldAutoApply,
        reasoning: combinedPredictions[0].reasoning,
        alternativeCategories: combinedPredictions.slice(1, 4).map(pred => ({
          categoryId: pred.categoryId,
          categoryName: pred.categoryName,
          confidence: pred.confidence,
          reason: pred.reasoning[0] || 'Alternative suggestion'
        })),
        processingTime: Date.now() - startTime
      };

      // Auto-apply if confidence is high enough
      if (shouldAutoApply) {
        await this.applyCategorizationToExpense(request.expenseId, result.recommendedCategoryId, request.organizationId);
      }

      // Cache the result
      this.categorizationCache.set(cacheKey, result);

      // Log categorization
      await this.auditLogService.logAction({
        organizationId: request.organizationId,
        userId: 'system',
        userEmail: '',
        action: 'EXPENSE_CATEGORIZED',
        resource: 'EXPENSE',
        resourceId: request.expenseId,
        details: {
          recommendedCategory: result.recommendedCategoryId,
          confidence: result.confidence,
          autoApplied: result.autoApplied,
          processingTime: result.processingTime,
          merchantName: request.merchantName,
          amount: request.amount
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'AI_CATEGORIZATION',
        success: true
      });

      return result;

    } catch (error) {
      // Log categorization failure
      await this.auditLogService.logAction({
        organizationId: request.organizationId,
        userId: 'system',
        userEmail: '',
        action: 'EXPENSE_CATEGORIZATION_FAILED',
        resource: 'EXPENSE',
        resourceId: request.expenseId,
        details: {
          error: error.message,
          merchantName: request.merchantName,
          amount: request.amount
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'AI_CATEGORIZATION',
        success: false
      });

      throw error;
    }
  }

  async batchCategorizeExpenses(requests: CategorizationRequest[]): Promise<CategorizationResult[]> {
    const results: CategorizationResult[] = [];
    const batchSize = 10; // Process in batches to avoid overwhelming the system

    for (let i = 0; i < requests.length; i += batchSize) {
      const batch = requests.slice(i, i + batchSize);
      const batchPromises = batch.map(request => this.categorizeExpense(request));
      const batchResults = await Promise.allSettled(batchPromises);

      batchResults.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        } else {
          // Create error result for failed categorization
          results.push({
            expenseId: batch[index].expenseId,
            predictions: [],
            recommendedCategoryId: '',
            recommendedCategoryName: 'Uncategorized',
            confidence: 0,
            autoApplied: false,
            reasoning: [`Categorization failed: ${result.reason}`],
            alternativeCategories: [],
            processingTime: 0
          });
        }
      });
    }

    return results;
  }

  async provideFeedback(feedback: CategorizationFeedback): Promise<void> {
    // Extract features for the expense
    const expense = await this.em.findOne('Expense', { id: feedback.expenseId });
    if (!expense) {
      throw new Error('Expense not found');
    }

    const features = await this.extractExpenseFeatures({
      expenseId: feedback.expenseId,
      organizationId: expense.organizationId,
      merchantName: expense.merchantName || '',
      description: expense.description,
      amount: expense.baseAmount,
      expenseDate: expense.expenseDate,
      employeeId: expense.employeeId,
      paymentMethod: expense.paymentMethod
    });

    // Update ML model with feedback
    await this.mlModelService.updateModelWithFeedback(
      expense.organizationId,
      feedback.expenseId,
      feedback.predictedCategoryId,
      feedback.actualCategoryId,
      feedback.userAction === 'ACCEPTED' ? 'CORRECT' : 'INCORRECT',
      features
    );

    // Store feedback for analytics
    await this.storeFeedback(feedback);

    // Log feedback
    await this.auditLogService.logAction({
      organizationId: expense.organizationId,
      userId: 'system',
      userEmail: '',
      action: 'CATEGORIZATION_FEEDBACK_RECEIVED',
      resource: 'EXPENSE',
      resourceId: feedback.expenseId,
      details: {
        predictedCategory: feedback.predictedCategoryId,
        actualCategory: feedback.actualCategoryId,
        userAction: feedback.userAction,
        confidence: feedback.confidence
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'AI_FEEDBACK',
      success: true
    });
  }

  async getCategorizationAnalytics(
    organizationId: string,
    startDate?: Date,
    endDate?: Date
  ): Promise<CategorizationAnalytics> {
    // Build query conditions
    const whereClause: any = { organizationId };
    if (startDate || endDate) {
      whereClause.createdAt = {};
      if (startDate) whereClause.createdAt.$gte = startDate;
      if (endDate) whereClause.createdAt.$lte = endDate;
    }

    // Get categorization history
    const categorizations = await this.em.find('ExpenseCategorization', whereClause);
    const feedback = await this.em.find('CategorizationFeedback', whereClause);

    // Calculate analytics
    const totalCategorizations = categorizations.length;
    const autoAppliedCount = categorizations.filter(c => c.autoApplied).length;
    const autoAppliedRate = totalCategorizations > 0 ? (autoAppliedCount / totalCategorizations) * 100 : 0;

    const averageConfidence = totalCategorizations > 0 
      ? categorizations.reduce((sum, c) => sum + c.confidence, 0) / totalCategorizations 
      : 0;

    // Calculate accuracy from feedback
    const correctFeedback = feedback.filter(f => f.userAction === 'ACCEPTED').length;
    const accuracyRate = feedback.length > 0 ? (correctFeedback / feedback.length) * 100 : 0;

    // Category distribution
    const categoryDistribution: Record<string, any> = {};
    categorizations.forEach(c => {
      if (!categoryDistribution[c.recommendedCategoryId]) {
        categoryDistribution[c.recommendedCategoryId] = {
          count: 0,
          totalConfidence: 0,
          correctPredictions: 0
        };
      }
      categoryDistribution[c.recommendedCategoryId].count++;
      categoryDistribution[c.recommendedCategoryId].totalConfidence += c.confidence;
    });

    // Add feedback data to category distribution
    feedback.forEach(f => {
      if (categoryDistribution[f.predictedCategoryId]) {
        if (f.userAction === 'ACCEPTED') {
          categoryDistribution[f.predictedCategoryId].correctPredictions++;
        }
      }
    });

    // Calculate final category metrics
    Object.keys(categoryDistribution).forEach(categoryId => {
      const data = categoryDistribution[categoryId];
      data.averageConfidence = data.count > 0 ? data.totalConfidence / data.count : 0;
      data.accuracyRate = data.count > 0 ? (data.correctPredictions / data.count) * 100 : 0;
      delete data.totalConfidence;
      delete data.correctPredictions;
    });

    // Get model performance metrics
    const modelMetrics = await this.mlModelService.getModelMetrics(organizationId);

    // Feedback statistics
    const totalFeedback = feedback.length;
    const acceptanceRate = totalFeedback > 0 
      ? (feedback.filter(f => f.userAction === 'ACCEPTED').length / totalFeedback) * 100 
      : 0;
    const rejectionRate = totalFeedback > 0 
      ? (feedback.filter(f => f.userAction === 'REJECTED').length / totalFeedback) * 100 
      : 0;
    const modificationRate = totalFeedback > 0 
      ? (feedback.filter(f => f.userAction === 'MODIFIED').length / totalFeedback) * 100 
      : 0;

    return {
      totalCategorizations,
      autoAppliedCount,
      autoAppliedRate,
      averageConfidence,
      accuracyRate,
      categoryDistribution,
      modelPerformance: {
        precision: modelMetrics?.precision || 0,
        recall: modelMetrics?.recall || 0,
        f1Score: modelMetrics?.f1Score || 0,
        lastTrainedAt: modelMetrics?.lastTrainedAt || new Date()
      },
      feedbackStats: {
        totalFeedback,
        acceptanceRate,
        rejectionRate,
        modificationRate
      }
    };
  }

  async retrainModel(organizationId: string): Promise<{
    success: boolean;
    previousAccuracy: number;
    newAccuracy: number;
    improvement: number;
  }> {
    const oldMetrics = await this.mlModelService.getModelMetrics(organizationId);
    const previousAccuracy = oldMetrics?.accuracy || 0;

    const retrainResult = await this.mlModelService.retrainModel(organizationId);

    // Clear categorization cache after retraining
    this.categorizationCache.clear();

    // Log retraining
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'ML_MODEL_RETRAINED',
      resource: 'ML_MODEL',
      resourceId: organizationId,
      details: {
        previousAccuracy,
        newAccuracy: retrainResult.newMetrics.accuracy,
        improvement: retrainResult.improvement
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'ML_TRAINING',
      success: retrainResult.success
    });

    return {
      success: retrainResult.success,
      previousAccuracy,
      newAccuracy: retrainResult.newMetrics.accuracy,
      improvement: retrainResult.improvement
    };
  }

  private async extractExpenseFeatures(request: CategorizationRequest): Promise<ExpenseFeatures> {
    const expenseDate = new Date(request.expenseDate);
    
    // Get employee information
    const employee = await this.em.findOne('User', { id: request.employeeId });
    
    // Get organization spending statistics
    const orgStats = await this.getOrganizationSpendingStats(request.organizationId);

    const features: ExpenseFeatures = {
      merchantName: request.merchantName,
      description: request.description,
      amount: request.amount,
      normalizedAmount: request.amount / (orgStats.averageAmount || 1),
      dayOfWeek: expenseDate.getDay(),
      hourOfDay: expenseDate.getHours(),
      monthOfYear: expenseDate.getMonth() + 1,
      isWeekend: expenseDate.getDay() === 0 || expenseDate.getDay() === 6,
      isBusinessHours: expenseDate.getHours() >= 9 && expenseDate.getHours() <= 17,
      paymentMethod: request.paymentMethod,
      employeeRole: employee?.role,
      departmentId: employee?.departmentId,
      merchantNameTokens: this.tokenize(request.merchantName),
      descriptionTokens: this.tokenize(request.description),
      amountBucket: this.getAmountBucket(request.amount, orgStats),
      employeeHistoricalCategories: await this.getEmployeeHistoricalCategories(request.employeeId, request.organizationId),
      merchantHistoricalCategory: await this.getMerchantHistoricalCategory(request.merchantName, request.organizationId)
    };

    if (request.location) {
      features.merchantLocation = request.location;
    }

    return features;
  }

  private async getRuleBasedSuggestions(request: CategorizationRequest): Promise<ModelPrediction[]> {
    const suggestions: ModelPrediction[] = [];

    // Merchant name-based rules
    const merchantLower = request.merchantName.toLowerCase();
    
    if (merchantLower.includes('starbucks') || merchantLower.includes('coffee') || merchantLower.includes('restaurant')) {
      suggestions.push({
        categoryId: 'meals',
        categoryName: 'Meals & Entertainment',
        confidence: 85,
        probability: 0.85,
        reasoning: ['Merchant name indicates food/beverage establishment'],
        alternativePredictions: []
      });
    }

    if (merchantLower.includes('uber') || merchantLower.includes('lyft') || merchantLower.includes('taxi')) {
      suggestions.push({
        categoryId: 'travel',
        categoryName: 'Travel & Transportation',
        confidence: 90,
        probability: 0.90,
        reasoning: ['Merchant name indicates transportation service'],
        alternativePredictions: []
      });
    }

    if (merchantLower.includes('hotel') || merchantLower.includes('marriott') || merchantLower.includes('hilton')) {
      suggestions.push({
        categoryId: 'accommodation',
        categoryName: 'Accommodation',
        confidence: 95,
        probability: 0.95,
        reasoning: ['Merchant name indicates lodging establishment'],
        alternativePredictions: []
      });
    }

    if (merchantLower.includes('office') || merchantLower.includes('staples') || merchantLower.includes('depot')) {
      suggestions.push({
        categoryId: 'office_supplies',
        categoryName: 'Office Supplies',
        confidence: 80,
        probability: 0.80,
        reasoning: ['Merchant name indicates office supply store'],
        alternativePredictions: []
      });
    }

    // Amount-based rules
    if (request.amount > 1000) {
      suggestions.push({
        categoryId: 'equipment',
        categoryName: 'Equipment & Hardware',
        confidence: 60,
        probability: 0.60,
        reasoning: ['High amount suggests equipment purchase'],
        alternativePredictions: []
      });
    }

    // Time-based rules
    const hour = new Date(request.expenseDate).getHours();
    if ((hour >= 11 && hour <= 14) || (hour >= 17 && hour <= 21)) {
      suggestions.push({
        categoryId: 'meals',
        categoryName: 'Meals & Entertainment',
        confidence: 70,
        probability: 0.70,
        reasoning: ['Time of day suggests meal expense'],
        alternativePredictions: []
      });
    }

    return suggestions.sort((a, b) => b.confidence - a.confidence);
  }

  private async combinePredictions(
    mlPrediction: ModelPrediction,
    ruleBasedSuggestions: ModelPrediction[]
  ): Promise<ModelPrediction[]> {
    const combined: ModelPrediction[] = [mlPrediction];

    // Add rule-based suggestions that don't conflict with ML prediction
    ruleBasedSuggestions.forEach(suggestion => {
      if (suggestion.categoryId !== mlPrediction.categoryId) {
        // Adjust confidence based on ML model confidence
        const adjustedConfidence = suggestion.confidence * 0.8; // Rule-based gets lower weight
        combined.push({
          ...suggestion,
          confidence: adjustedConfidence,
          reasoning: [...suggestion.reasoning, 'Rule-based suggestion']
        });
      }
    });

    // If rule-based suggestion matches ML prediction, boost confidence
    const matchingRule = ruleBasedSuggestions.find(s => s.categoryId === mlPrediction.categoryId);
    if (matchingRule) {
      combined[0] = {
        ...mlPrediction,
        confidence: Math.min(100, mlPrediction.confidence * 1.1),
        reasoning: [...mlPrediction.reasoning, 'Confirmed by rule-based analysis']
      };
    }

    return combined.sort((a, b) => b.confidence - a.confidence);
  }

  private async shouldAutoApplyCategorization(
    prediction: ModelPrediction,
    organizationId: string
  ): Promise<boolean> {
    // Get organization's auto-categorization settings
    const settings = await this.getAutoCategorizationSettings(organizationId);
    
    return prediction.confidence >= settings.confidenceThreshold && settings.enabled;
  }

  private async applyCategorizationToExpense(
    expenseId: string,
    categoryId: string,
    organizationId: string
  ): Promise<void> {
    const expense = await this.em.findOne('Expense', { id: expenseId, organizationId });
    if (expense) {
      expense.categoryId = categoryId;
      expense.updatedAt = new Date();
      
      // Add AI categorization metadata
      if (!expense.customFields) {
        expense.customFields = {};
      }
      expense.customFields.aiCategorized = {
        categoryId,
        appliedAt: new Date(),
        confidence: 0 // Will be updated with actual confidence
      };

      await this.em.persistAndFlush(expense);
    }
  }

  private async storeFeedback(feedback: CategorizationFeedback): Promise<void> {
    // In a real implementation, this would store feedback in a dedicated table
    // For now, we'll just log it
    console.log('Storing categorization feedback:', feedback);
  }

  private async getOrganizationSpendingStats(organizationId: string): Promise<{
    averageAmount: number;
    medianAmount: number;
    totalExpenses: number;
  }> {
    // Mock implementation - in production, this would query actual statistics
    return {
      averageAmount: 75.50,
      medianAmount: 45.00,
      totalExpenses: 1250
    };
  }

  private async getAutoCategorizationSettings(organizationId: string): Promise<{
    enabled: boolean;
    confidenceThreshold: number;
  }> {
    // Mock implementation - in production, this would query organization settings
    return {
      enabled: true,
      confidenceThreshold: 80
    };
  }

  private async getEmployeeHistoricalCategories(employeeId: string, organizationId: string): Promise<string[]> {
    const expenses = await this.em.find('Expense', {
      employeeId,
      organizationId,
      categoryId: { $ne: null }
    }, {
      limit: 50,
      orderBy: { createdAt: 'DESC' }
    });

    const categoryFrequency = new Map<string, number>();
    expenses.forEach(expense => {
      const count = categoryFrequency.get(expense.categoryId) || 0;
      categoryFrequency.set(expense.categoryId, count + 1);
    });

    return Array.from(categoryFrequency.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([categoryId]) => categoryId);
  }

  private async getMerchantHistoricalCategory(merchantName: string, organizationId: string): Promise<string | undefined> {
    const expenses = await this.em.find('Expense', {
      organizationId,
      merchantName: { $ilike: `%${merchantName}%` },
      categoryId: { $ne: null }
    }, {
      limit: 20,
      orderBy: { createdAt: 'DESC' }
    });

    if (expenses.length === 0) return undefined;

    const categoryFrequency = new Map<string, number>();
    expenses.forEach(expense => {
      const count = categoryFrequency.get(expense.categoryId) || 0;
      categoryFrequency.set(expense.categoryId, count + 1);
    });

    const mostCommon = Array.from(categoryFrequency.entries())
      .sort((a, b) => b[1] - a[1])[0];

    return mostCommon ? mostCommon[0] : undefined;
  }

  private tokenize(text: string): string[] {
    return text.toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(token => token.length > 2);
  }

  private getAmountBucket(amount: number, orgStats: any): string {
    if (amount < orgStats.medianAmount * 0.5) return 'LOW';
    if (amount < orgStats.medianAmount * 2) return 'MEDIUM';
    return 'HIGH';
  }

  private generateCacheKey(request: CategorizationRequest): string {
    return `${request.organizationId}-${request.merchantName}-${request.amount}-${request.paymentMethod}`;
  }
}
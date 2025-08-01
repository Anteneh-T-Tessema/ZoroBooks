import { EntityManager } from '@mikro-orm/core';
import { MLModelService } from './MLModelService';
import { AuditLogService } from './AuditLogService';

export interface FeedbackEvent {
  id: string;
  organizationId: string;
  expenseId: string;
  employeeId: string;
  predictedCategoryId: string;
  actualCategoryId: string;
  confidence: number;
  feedbackType: 'ACCEPTED' | 'REJECTED' | 'CORRECTED' | 'IGNORED';
  correctionReason?: string;
  userInteractionTime: number; // Time spent reviewing in milliseconds
  contextData: {
    merchantName: string;
    amount: number;
    description: string;
    paymentMethod: string;
    expenseDate: Date;
  };
  timestamp: Date;
  sessionId?: string;
}

export interface LearningPattern {
  id: string;
  organizationId: string;
  patternType: 'MERCHANT_CATEGORY' | 'AMOUNT_CATEGORY' | 'TIME_CATEGORY' | 'EMPLOYEE_PREFERENCE' | 'CORRECTION_PATTERN';
  pattern: Record<string, any>;
  confidence: number;
  supportCount: number; // Number of examples supporting this pattern
  lastUpdated: Date;
  isActive: boolean;
}

export interface FeedbackAnalytics {
  totalFeedback: number;
  acceptanceRate: number;
  rejectionRate: number;
  correctionRate: number;
  averageConfidenceAccepted: number;
  averageConfidenceRejected: number;
  commonCorrections: Array<{
    fromCategory: string;
    toCategory: string;
    count: number;
    confidence: number;
  }>;
  learningPatterns: LearningPattern[];
  modelImprovementMetrics: {
    accuracyImprovement: number;
    confidenceImprovement: number;
    retrainingTriggers: number;
  };
}

export interface ContinuousLearningResult {
  patternsLearned: number;
  modelUpdated: boolean;
  accuracyImprovement: number;
  newRulesGenerated: number;
  processingTime: number;
}

export class CategorizationFeedbackService {
  private mlModelService: MLModelService;
  private auditLogService: AuditLogService;
  private feedbackBuffer: Map<string, FeedbackEvent[]> = new Map();
  private learningPatterns: Map<string, LearningPattern[]> = new Map();
  private processingQueue: FeedbackEvent[] = [];

  constructor(private em: EntityManager) {
    this.mlModelService = new MLModelService(em);
    this.auditLogService = new AuditLogService(em);
    
    // Start continuous learning process
    this.startContinuousLearning();
  }

  async recordFeedback(feedback: Omit<FeedbackEvent, 'id' | 'timestamp'>): Promise<FeedbackEvent> {
    const feedbackEvent: FeedbackEvent = {
      ...feedback,
      id: this.generateId(),
      timestamp: new Date()
    };

    // Add to processing queue
    this.processingQueue.push(feedbackEvent);

    // Add to organization's feedback buffer
    if (!this.feedbackBuffer.has(feedback.organizationId)) {
      this.feedbackBuffer.set(feedback.organizationId, []);
    }
    this.feedbackBuffer.get(feedback.organizationId)!.push(feedbackEvent);

    // Store feedback in database
    await this.storeFeedback(feedbackEvent);

    // Immediate learning for high-confidence corrections
    if (feedback.feedbackType === 'CORRECTED' && feedback.confidence > 80) {
      await this.processImmediateLearning(feedbackEvent);
    }

    // Log feedback
    await this.auditLogService.logAction({
      organizationId: feedback.organizationId,
      userId: feedback.employeeId,
      userEmail: '',
      action: 'CATEGORIZATION_FEEDBACK_RECORDED',
      resource: 'EXPENSE',
      resourceId: feedback.expenseId,
      details: {
        feedbackType: feedback.feedbackType,
        predictedCategory: feedback.predictedCategoryId,
        actualCategory: feedback.actualCategoryId,
        confidence: feedback.confidence,
        userInteractionTime: feedback.userInteractionTime
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'AI_FEEDBACK',
      success: true
    });

    return feedbackEvent;
  }

  async processContinuousLearning(organizationId: string): Promise<ContinuousLearningResult> {
    const startTime = Date.now();
    let patternsLearned = 0;
    let modelUpdated = false;
    let accuracyImprovement = 0;
    let newRulesGenerated = 0;

    try {
      // Get feedback buffer for organization
      const feedbackEvents = this.feedbackBuffer.get(organizationId) || [];
      
      if (feedbackEvents.length < 10) {
        // Not enough feedback for meaningful learning
        return {
          patternsLearned: 0,
          modelUpdated: false,
          accuracyImprovement: 0,
          newRulesGenerated: 0,
          processingTime: Date.now() - startTime
        };
      }

      // 1. Learn new patterns from feedback
      const newPatterns = await this.extractLearningPatterns(feedbackEvents);
      patternsLearned = newPatterns.length;

      // 2. Update existing patterns
      await this.updateLearningPatterns(organizationId, newPatterns);

      // 3. Generate new rules from patterns
      const generatedRules = await this.generateRulesFromPatterns(organizationId, newPatterns);
      newRulesGenerated = generatedRules.length;

      // 4. Check if model retraining is needed
      const shouldRetrain = await this.shouldTriggerRetraining(organizationId, feedbackEvents);
      
      if (shouldRetrain) {
        const oldMetrics = await this.mlModelService.getModelMetrics(organizationId);
        const oldAccuracy = oldMetrics?.accuracy || 0;

        // Retrain model with new feedback data
        await this.retrainModelWithFeedback(organizationId, feedbackEvents);
        
        const newMetrics = await this.mlModelService.getModelMetrics(organizationId);
        const newAccuracy = newMetrics?.accuracy || 0;
        
        accuracyImprovement = newAccuracy - oldAccuracy;
        modelUpdated = true;
      }

      // 5. Clear processed feedback from buffer
      this.feedbackBuffer.set(organizationId, []);

      // Log continuous learning completion
      await this.auditLogService.logAction({
        organizationId,
        userId: 'system',
        userEmail: '',
        action: 'CONTINUOUS_LEARNING_COMPLETED',
        resource: 'ML_MODEL',
        resourceId: organizationId,
        details: {
          patternsLearned,
          modelUpdated,
          accuracyImprovement,
          newRulesGenerated,
          feedbackProcessed: feedbackEvents.length,
          processingTime: Date.now() - startTime
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'AI_LEARNING',
        success: true
      });

      return {
        patternsLearned,
        modelUpdated,
        accuracyImprovement,
        newRulesGenerated,
        processingTime: Date.now() - startTime
      };

    } catch (error) {
      await this.auditLogService.logAction({
        organizationId,
        userId: 'system',
        userEmail: '',
        action: 'CONTINUOUS_LEARNING_FAILED',
        resource: 'ML_MODEL',
        resourceId: organizationId,
        details: {
          error: error.message,
          processingTime: Date.now() - startTime
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'AI_LEARNING',
        success: false
      });

      throw error;
    }
  }

  async getFeedbackAnalytics(
    organizationId: string,
    startDate?: Date,
    endDate?: Date
  ): Promise<FeedbackAnalytics> {
    // Build query conditions
    const whereClause: any = { organizationId };
    if (startDate || endDate) {
      whereClause.timestamp = {};
      if (startDate) whereClause.timestamp.$gte = startDate;
      if (endDate) whereClause.timestamp.$lte = endDate;
    }

    // Get feedback events
    const feedbackEvents = await this.em.find('FeedbackEvent', whereClause);
    
    const totalFeedback = feedbackEvents.length;
    if (totalFeedback === 0) {
      return this.getEmptyAnalytics();
    }

    // Calculate rates
    const accepted = feedbackEvents.filter(f => f.feedbackType === 'ACCEPTED').length;
    const rejected = feedbackEvents.filter(f => f.feedbackType === 'REJECTED').length;
    const corrected = feedbackEvents.filter(f => f.feedbackType === 'CORRECTED').length;

    const acceptanceRate = (accepted / totalFeedback) * 100;
    const rejectionRate = (rejected / totalFeedback) * 100;
    const correctionRate = (corrected / totalFeedback) * 100;

    // Calculate confidence averages
    const acceptedEvents = feedbackEvents.filter(f => f.feedbackType === 'ACCEPTED');
    const rejectedEvents = feedbackEvents.filter(f => f.feedbackType === 'REJECTED');

    const averageConfidenceAccepted = acceptedEvents.length > 0
      ? acceptedEvents.reduce((sum, f) => sum + f.confidence, 0) / acceptedEvents.length
      : 0;

    const averageConfidenceRejected = rejectedEvents.length > 0
      ? rejectedEvents.reduce((sum, f) => sum + f.confidence, 0) / rejectedEvents.length
      : 0;

    // Find common corrections
    const correctionMap = new Map<string, { count: number; totalConfidence: number }>();
    feedbackEvents
      .filter(f => f.feedbackType === 'CORRECTED')
      .forEach(f => {
        const key = `${f.predictedCategoryId}->${f.actualCategoryId}`;
        if (!correctionMap.has(key)) {
          correctionMap.set(key, { count: 0, totalConfidence: 0 });
        }
        const data = correctionMap.get(key)!;
        data.count++;
        data.totalConfidence += f.confidence;
      });

    const commonCorrections = Array.from(correctionMap.entries())
      .map(([key, data]) => {
        const [fromCategory, toCategory] = key.split('->');
        return {
          fromCategory,
          toCategory,
          count: data.count,
          confidence: data.totalConfidence / data.count
        };
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Get learning patterns
    const learningPatterns = this.learningPatterns.get(organizationId) || [];

    // Get model improvement metrics
    const modelMetrics = await this.mlModelService.getModelMetrics(organizationId);
    const modelImprovementMetrics = {
      accuracyImprovement: 0, // Would be calculated from historical data
      confidenceImprovement: 0, // Would be calculated from historical data
      retrainingTriggers: 0 // Would be tracked from retraining events
    };

    return {
      totalFeedback,
      acceptanceRate,
      rejectionRate,
      correctionRate,
      averageConfidenceAccepted,
      averageConfidenceRejected,
      commonCorrections,
      learningPatterns,
      modelImprovementMetrics
    };
  }

  async getPersonalizedSuggestions(
    employeeId: string,
    organizationId: string
  ): Promise<Array<{
    suggestion: string;
    confidence: number;
    basedOn: string;
  }>> {
    const suggestions: Array<{ suggestion: string; confidence: number; basedOn: string }> = [];

    // Get employee's feedback history
    const employeeFeedback = await this.em.find('FeedbackEvent', {
      employeeId,
      organizationId
    }, {
      limit: 50,
      orderBy: { timestamp: 'DESC' }
    });

    if (employeeFeedback.length === 0) {
      return suggestions;
    }

    // Analyze correction patterns
    const correctionPatterns = new Map<string, number>();
    employeeFeedback
      .filter(f => f.feedbackType === 'CORRECTED')
      .forEach(f => {
        const pattern = `${f.contextData.merchantName}->${f.actualCategoryId}`;
        correctionPatterns.set(pattern, (correctionPatterns.get(pattern) || 0) + 1);
      });

    // Generate suggestions based on patterns
    correctionPatterns.forEach((count, pattern) => {
      const [merchantName, categoryId] = pattern.split('->');
      if (count >= 2) {
        suggestions.push({
          suggestion: `Consider categorizing ${merchantName} expenses as ${this.getCategoryName(categoryId)}`,
          confidence: Math.min(95, 60 + (count * 10)),
          basedOn: `${count} previous corrections`
        });
      }
    });

    // Analyze rejection patterns
    const rejectionPatterns = new Map<string, number>();
    employeeFeedback
      .filter(f => f.feedbackType === 'REJECTED')
      .forEach(f => {
        rejectionPatterns.set(f.predictedCategoryId, (rejectionPatterns.get(f.predictedCategoryId) || 0) + 1);
      });

    rejectionPatterns.forEach((count, categoryId) => {
      if (count >= 3) {
        suggestions.push({
          suggestion: `Avoid auto-categorizing as ${this.getCategoryName(categoryId)} for this employee`,
          confidence: 80,
          basedOn: `${count} rejections of this category`
        });
      }
    });

    return suggestions.sort((a, b) => b.confidence - a.confidence).slice(0, 5);
  }

  private async extractLearningPatterns(feedbackEvents: FeedbackEvent[]): Promise<LearningPattern[]> {
    const patterns: LearningPattern[] = [];

    // 1. Merchant-Category patterns
    const merchantCategoryMap = new Map<string, Map<string, number>>();
    feedbackEvents
      .filter(f => f.feedbackType === 'CORRECTED' || f.feedbackType === 'ACCEPTED')
      .forEach(f => {
        const merchantName = f.contextData.merchantName.toLowerCase();
        const categoryId = f.actualCategoryId;
        
        if (!merchantCategoryMap.has(merchantName)) {
          merchantCategoryMap.set(merchantName, new Map());
        }
        const categoryMap = merchantCategoryMap.get(merchantName)!;
        categoryMap.set(categoryId, (categoryMap.get(categoryId) || 0) + 1);
      });

    merchantCategoryMap.forEach((categoryMap, merchantName) => {
      const totalCount = Array.from(categoryMap.values()).reduce((sum, count) => sum + count, 0);
      const dominantCategory = Array.from(categoryMap.entries())
        .sort((a, b) => b[1] - a[1])[0];

      if (dominantCategory && dominantCategory[1] / totalCount > 0.7 && totalCount >= 3) {
        patterns.push({
          id: this.generateId(),
          organizationId: feedbackEvents[0].organizationId,
          patternType: 'MERCHANT_CATEGORY',
          pattern: {
            merchantName,
            categoryId: dominantCategory[0],
            strength: dominantCategory[1] / totalCount
          },
          confidence: Math.min(95, 60 + (dominantCategory[1] * 10)),
          supportCount: dominantCategory[1],
          lastUpdated: new Date(),
          isActive: true
        });
      }
    });

    // 2. Amount-Category patterns
    const amountCategoryPatterns = new Map<string, Array<{ amount: number; categoryId: string }>>();
    feedbackEvents
      .filter(f => f.feedbackType === 'CORRECTED' || f.feedbackType === 'ACCEPTED')
      .forEach(f => {
        const amountBucket = this.getAmountBucket(f.contextData.amount);
        if (!amountCategoryPatterns.has(amountBucket)) {
          amountCategoryPatterns.set(amountBucket, []);
        }
        amountCategoryPatterns.get(amountBucket)!.push({
          amount: f.contextData.amount,
          categoryId: f.actualCategoryId
        });
      });

    // 3. Employee preference patterns
    const employeePreferences = new Map<string, Map<string, number>>();
    feedbackEvents.forEach(f => {
      if (!employeePreferences.has(f.employeeId)) {
        employeePreferences.set(f.employeeId, new Map());
      }
      const prefs = employeePreferences.get(f.employeeId)!;
      
      if (f.feedbackType === 'ACCEPTED') {
        prefs.set(f.actualCategoryId, (prefs.get(f.actualCategoryId) || 0) + 1);
      } else if (f.feedbackType === 'REJECTED') {
        prefs.set(f.predictedCategoryId, (prefs.get(f.predictedCategoryId) || 0) - 1);
      }
    });

    return patterns;
  }

  private async updateLearningPatterns(organizationId: string, newPatterns: LearningPattern[]): Promise<void> {
    const existingPatterns = this.learningPatterns.get(organizationId) || [];
    
    // Merge new patterns with existing ones
    const patternMap = new Map<string, LearningPattern>();
    
    // Add existing patterns
    existingPatterns.forEach(pattern => {
      const key = this.getPatternKey(pattern);
      patternMap.set(key, pattern);
    });

    // Update with new patterns
    newPatterns.forEach(newPattern => {
      const key = this.getPatternKey(newPattern);
      const existing = patternMap.get(key);
      
      if (existing) {
        // Update existing pattern
        existing.confidence = Math.min(100, (existing.confidence + newPattern.confidence) / 2);
        existing.supportCount += newPattern.supportCount;
        existing.lastUpdated = new Date();
      } else {
        // Add new pattern
        patternMap.set(key, newPattern);
      }
    });

    // Store updated patterns
    this.learningPatterns.set(organizationId, Array.from(patternMap.values()));
  }

  private async generateRulesFromPatterns(organizationId: string, patterns: LearningPattern[]): Promise<any[]> {
    const rules: any[] = [];

    patterns.forEach(pattern => {
      if (pattern.confidence > 80 && pattern.supportCount >= 5) {
        switch (pattern.patternType) {
          case 'MERCHANT_CATEGORY':
            rules.push({
              type: 'merchant_category_rule',
              condition: `merchantName.toLowerCase().includes('${pattern.pattern.merchantName}')`,
              action: `suggestCategory('${pattern.pattern.categoryId}')`,
              confidence: pattern.confidence,
              source: 'learned_pattern'
            });
            break;
          
          case 'EMPLOYEE_PREFERENCE':
            rules.push({
              type: 'employee_preference_rule',
              condition: `employeeId === '${pattern.pattern.employeeId}' && categoryId === '${pattern.pattern.categoryId}'`,
              action: `boostConfidence(${pattern.confidence})`,
              confidence: pattern.confidence,
              source: 'learned_pattern'
            });
            break;
        }
      }
    });

    return rules;
  }

  private async shouldTriggerRetraining(organizationId: string, feedbackEvents: FeedbackEvent[]): Promise<boolean> {
    // Check if there's enough negative feedback to warrant retraining
    const negativeEvents = feedbackEvents.filter(f => f.feedbackType === 'REJECTED' || f.feedbackType === 'CORRECTED');
    const negativeRate = negativeEvents.length / feedbackEvents.length;

    if (negativeRate > 0.3) {
      return true;
    }

    // Check if there are significant correction patterns
    const correctionPatterns = new Map<string, number>();
    negativeEvents.forEach(f => {
      const pattern = `${f.predictedCategoryId}->${f.actualCategoryId}`;
      correctionPatterns.set(pattern, (correctionPatterns.get(pattern) || 0) + 1);
    });

    const significantCorrections = Array.from(correctionPatterns.values()).filter(count => count >= 3);
    if (significantCorrections.length > 0) {
      return true;
    }

    // Check model age and performance
    const modelMetrics = await this.mlModelService.getModelMetrics(organizationId);
    if (modelMetrics && modelMetrics.accuracy < 0.8) {
      return true;
    }

    return false;
  }

  private async retrainModelWithFeedback(organizationId: string, feedbackEvents: FeedbackEvent[]): Promise<void> {
    // Convert feedback events to training data
    const trainingData = feedbackEvents
      .filter(f => f.feedbackType === 'CORRECTED' || f.feedbackType === 'ACCEPTED')
      .map(f => ({
        id: f.id,
        organizationId: f.organizationId,
        features: {
          merchantName: f.contextData.merchantName,
          description: f.contextData.description,
          amount: f.contextData.amount,
          paymentMethod: f.contextData.paymentMethod,
          // Add other features...
        },
        label: f.actualCategoryId,
        labelName: this.getCategoryName(f.actualCategoryId),
        confidence: f.feedbackType === 'ACCEPTED' ? 1.0 : 0.9,
        source: 'USER_CONFIRMED' as const,
        createdAt: f.timestamp
      }));

    // Update ML model with new training data
    await this.mlModelService.updateModelWithFeedback(
      organizationId,
      feedbackEvents[0].expenseId,
      feedbackEvents[0].predictedCategoryId,
      feedbackEvents[0].actualCategoryId,
      'CORRECT',
      trainingData[0].features as any
    );
  }

  private async processImmediateLearning(feedback: FeedbackEvent): Promise<void> {
    // For high-confidence corrections, immediately update patterns
    if (feedback.feedbackType === 'CORRECTED') {
      const pattern: LearningPattern = {
        id: this.generateId(),
        organizationId: feedback.organizationId,
        patternType: 'MERCHANT_CATEGORY',
        pattern: {
          merchantName: feedback.contextData.merchantName.toLowerCase(),
          categoryId: feedback.actualCategoryId,
          strength: 1.0
        },
        confidence: feedback.confidence,
        supportCount: 1,
        lastUpdated: new Date(),
        isActive: true
      };

      // Update patterns immediately
      if (!this.learningPatterns.has(feedback.organizationId)) {
        this.learningPatterns.set(feedback.organizationId, []);
      }
      this.learningPatterns.get(feedback.organizationId)!.push(pattern);
    }
  }

  private async storeFeedback(feedback: FeedbackEvent): Promise<void> {
    // In a real implementation, this would store in database
    // For now, we'll just log it
    console.log('Storing feedback:', feedback.id);
  }

  private startContinuousLearning(): void {
    // Process learning every 5 minutes
    setInterval(async () => {
      const organizations = Array.from(this.feedbackBuffer.keys());
      
      for (const organizationId of organizations) {
        try {
          await this.processContinuousLearning(organizationId);
        } catch (error) {
          console.error(`Continuous learning failed for organization ${organizationId}:`, error);
        }
      }
    }, 5 * 60 * 1000); // 5 minutes
  }

  private getEmptyAnalytics(): FeedbackAnalytics {
    return {
      totalFeedback: 0,
      acceptanceRate: 0,
      rejectionRate: 0,
      correctionRate: 0,
      averageConfidenceAccepted: 0,
      averageConfidenceRejected: 0,
      commonCorrections: [],
      learningPatterns: [],
      modelImprovementMetrics: {
        accuracyImprovement: 0,
        confidenceImprovement: 0,
        retrainingTriggers: 0
      }
    };
  }

  private getPatternKey(pattern: LearningPattern): string {
    return `${pattern.patternType}-${JSON.stringify(pattern.pattern)}`;
  }

  private getAmountBucket(amount: number): string {
    if (amount < 25) return 'SMALL';
    if (amount < 100) return 'MEDIUM';
    if (amount < 500) return 'LARGE';
    return 'VERY_LARGE';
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

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
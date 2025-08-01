import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { CategorizationFeedbackService, FeedbackEvent } from '../services/CategorizationFeedbackService';
import { AICategorizationService } from '../services/AICategorizationService';

export class CategorizationFeedbackController {
  private feedbackService: CategorizationFeedbackService;
  private aiCategorizationService: AICategorizationService;

  constructor(private em: EntityManager) {
    this.feedbackService = new CategorizationFeedbackService(em);
    this.aiCategorizationService = new AICategorizationService(em);
  }

  async recordFeedback(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        expenseId,
        employeeId,
        predictedCategoryId,
        actualCategoryId,
        confidence,
        feedbackType,
        correctionReason,
        userInteractionTime,
        contextData,
        sessionId
      } = req.body;

      if (!expenseId || !employeeId || !predictedCategoryId || !actualCategoryId || !feedbackType) {
        res.status(400).json({
          success: false,
          message: 'Missing required fields: expenseId, employeeId, predictedCategoryId, actualCategoryId, feedbackType'
        });
        return;
      }

      const feedbackEvent = await this.feedbackService.recordFeedback({
        organizationId,
        expenseId,
        employeeId,
        predictedCategoryId,
        actualCategoryId,
        confidence: confidence || 0,
        feedbackType,
        correctionReason,
        userInteractionTime: userInteractionTime || 0,
        contextData: contextData || {},
        sessionId
      });

      res.json({
        success: true,
        data: feedbackEvent,
        message: 'Feedback recorded successfully'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to record feedback'
      });
    }
  }

  async getFeedbackAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { startDate, endDate } = req.query;

      const analytics = await this.feedbackService.getFeedbackAnalytics(
        organizationId,
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined
      );

      res.json({
        success: true,
        data: analytics,
        message: 'Feedback analytics retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve feedback analytics'
      });
    }
  }

  async triggerContinuousLearning(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const result = await this.feedbackService.processContinuousLearning(organizationId);

      res.json({
        success: true,
        data: result,
        message: 'Continuous learning process completed'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to process continuous learning'
      });
    }
  }

  async getPersonalizedSuggestions(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, employeeId } = req.params;

      const suggestions = await this.feedbackService.getPersonalizedSuggestions(
        employeeId,
        organizationId
      );

      res.json({
        success: true,
        data: suggestions,
        message: 'Personalized suggestions retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve personalized suggestions'
      });
    }
  }

  async getFeedbackHistory(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        employeeId,
        feedbackType,
        startDate,
        endDate,
        page = '1',
        limit = '20'
      } = req.query;

      // Build filter conditions
      const whereClause: any = { organizationId };

      if (employeeId) {
        whereClause.employeeId = employeeId;
      }

      if (feedbackType) {
        whereClause.feedbackType = feedbackType;
      }

      if (startDate || endDate) {
        whereClause.timestamp = {};
        if (startDate) {
          whereClause.timestamp.$gte = new Date(startDate as string);
        }
        if (endDate) {
          whereClause.timestamp.$lte = new Date(endDate as string);
        }
      }

      const pagination = {
        page: parseInt(page as string),
        limit: parseInt(limit as string)
      };

      // Get feedback history
      const [feedbackEvents, total] = await this.em.findAndCount('FeedbackEvent', whereClause, {
        orderBy: { timestamp: 'DESC' },
        limit: pagination.limit,
        offset: (pagination.page - 1) * pagination.limit
      });

      res.json({
        success: true,
        data: {
          feedbackEvents,
          pagination: {
            page: pagination.page,
            limit: pagination.limit,
            total,
            totalPages: Math.ceil(total / pagination.limit)
          }
        },
        message: 'Feedback history retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve feedback history'
      });
    }
  }

  async getLearningPatterns(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { patternType, minConfidence = '70', minSupport = '3' } = req.query;

      // Get feedback analytics which includes learning patterns
      const analytics = await this.feedbackService.getFeedbackAnalytics(organizationId);
      
      let patterns = analytics.learningPatterns;

      // Apply filters
      if (patternType) {
        patterns = patterns.filter(p => p.patternType === patternType);
      }

      patterns = patterns.filter(p => 
        p.confidence >= parseInt(minConfidence as string) &&
        p.supportCount >= parseInt(minSupport as string)
      );

      // Sort by confidence
      patterns.sort((a, b) => b.confidence - a.confidence);

      res.json({
        success: true,
        data: {
          patterns,
          summary: {
            totalPatterns: patterns.length,
            averageConfidence: patterns.length > 0 
              ? patterns.reduce((sum, p) => sum + p.confidence, 0) / patterns.length 
              : 0,
            patternTypes: [...new Set(patterns.map(p => p.patternType))]
          }
        },
        message: 'Learning patterns retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve learning patterns'
      });
    }
  }

  async getModelImprovementMetrics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { timeframe = '30' } = req.query; // days

      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - parseInt(timeframe as string));

      // Get feedback analytics for the timeframe
      const analytics = await this.feedbackService.getFeedbackAnalytics(
        organizationId,
        startDate,
        endDate
      );

      // Calculate improvement metrics
      const improvementMetrics = {
        feedbackVolume: analytics.totalFeedback,
        acceptanceRate: analytics.acceptanceRate,
        correctionRate: analytics.correctionRate,
        learningVelocity: analytics.learningPatterns.length,
        modelPerformance: analytics.modelImprovementMetrics,
        topCorrections: analytics.commonCorrections.slice(0, 5),
        confidenceTrends: {
          acceptedConfidence: analytics.averageConfidenceAccepted,
          rejectedConfidence: analytics.averageConfidenceRejected,
          confidenceGap: analytics.averageConfidenceAccepted - analytics.averageConfidenceRejected
        }
      };

      res.json({
        success: true,
        data: improvementMetrics,
        message: 'Model improvement metrics retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve model improvement metrics'
      });
    }
  }

  async testAnomalyDetection(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        expenseId,
        merchantName,
        description,
        amount,
        expenseDate,
        employeeId,
        paymentMethod
      } = req.body;

      if (!merchantName || !amount || !employeeId) {
        res.status(400).json({
          success: false,
          message: 'Missing required fields: merchantName, amount, employeeId'
        });
        return;
      }

      const request = {
        expenseId: expenseId || `test-${Date.now()}`,
        organizationId,
        merchantName,
        description: description || '',
        amount: parseFloat(amount),
        expenseDate: expenseDate ? new Date(expenseDate) : new Date(),
        employeeId,
        paymentMethod: paymentMethod || 'CREDIT_CARD'
      };

      const result = await this.aiCategorizationService.predictCategoryWithContext(
        request,
        true // Include anomaly detection
      );

      res.json({
        success: true,
        data: {
          anomalyResult: result.anomalyResult,
          suggestions: result.suggestions,
          processingTime: result.processingTime
        },
        message: 'Anomaly detection completed'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to perform anomaly detection'
      });
    }
  }

  async getFeedbackTrends(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { 
        timeframe = '30',
        groupBy = 'day'
      } = req.query;

      const endDate = new Date();
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - parseInt(timeframe as string));

      // Get feedback events for the timeframe
      const feedbackEvents = await this.em.find('FeedbackEvent', {
        organizationId,
        timestamp: {
          $gte: startDate,
          $lte: endDate
        }
      }, {
        orderBy: { timestamp: 'ASC' }
      });

      // Group feedback by time period
      const trendMap = new Map<string, {
        accepted: number;
        rejected: number;
        corrected: number;
        totalConfidence: number;
        count: number;
      }>();

      feedbackEvents.forEach(feedback => {
        let period: string;
        const date = new Date(feedback.timestamp);

        switch (groupBy) {
          case 'hour':
            period = date.toISOString().substring(0, 13); // YYYY-MM-DDTHH
            break;
          case 'day':
            period = date.toISOString().substring(0, 10); // YYYY-MM-DD
            break;
          case 'week':
            const weekStart = new Date(date);
            weekStart.setDate(date.getDate() - date.getDay());
            period = weekStart.toISOString().substring(0, 10);
            break;
          case 'month':
            period = date.toISOString().substring(0, 7); // YYYY-MM
            break;
          default:
            period = date.toISOString().substring(0, 10);
        }

        if (!trendMap.has(period)) {
          trendMap.set(period, {
            accepted: 0,
            rejected: 0,
            corrected: 0,
            totalConfidence: 0,
            count: 0
          });
        }

        const trend = trendMap.get(period)!;
        trend.count++;
        trend.totalConfidence += feedback.confidence;

        switch (feedback.feedbackType) {
          case 'ACCEPTED':
            trend.accepted++;
            break;
          case 'REJECTED':
            trend.rejected++;
            break;
          case 'CORRECTED':
            trend.corrected++;
            break;
        }
      });

      // Convert to array and calculate rates
      const trends = Array.from(trendMap.entries())
        .map(([period, data]) => ({
          period,
          accepted: data.accepted,
          rejected: data.rejected,
          corrected: data.corrected,
          total: data.count,
          acceptanceRate: data.count > 0 ? (data.accepted / data.count) * 100 : 0,
          rejectionRate: data.count > 0 ? (data.rejected / data.count) * 100 : 0,
          correctionRate: data.count > 0 ? (data.corrected / data.count) * 100 : 0,
          averageConfidence: data.count > 0 ? data.totalConfidence / data.count : 0
        }))
        .sort((a, b) => a.period.localeCompare(b.period));

      res.json({
        success: true,
        data: {
          trends,
          summary: {
            totalFeedback: feedbackEvents.length,
            timeframe: parseInt(timeframe as string),
            groupBy,
            overallAcceptanceRate: feedbackEvents.length > 0 
              ? (feedbackEvents.filter(f => f.feedbackType === 'ACCEPTED').length / feedbackEvents.length) * 100 
              : 0
          }
        },
        message: 'Feedback trends retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve feedback trends'
      });
    }
  }
}
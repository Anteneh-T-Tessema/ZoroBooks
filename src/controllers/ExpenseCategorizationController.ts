import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ExpenseCategorizationService, CategorizationRequest } from '../services/ExpenseCategorizationService';
import { MLModelService, ModelConfiguration } from '../services/MLModelService';

export class ExpenseCategorizationController {
  private categorizationService: ExpenseCategorizationService;
  private mlModelService: MLModelService;

  constructor(private em: EntityManager) {
    this.categorizationService = new ExpenseCategorizationService(em);
    this.mlModelService = new MLModelService(em);
  }

  async categorizeExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        expenseId,
        merchantName,
        description,
        amount,
        expenseDate,
        employeeId,
        paymentMethod,
        location
      } = req.body;

      if (!expenseId || !merchantName || !amount || !expenseDate || !employeeId || !paymentMethod) {
        res.status(400).json({
          success: false,
          message: 'Missing required fields: expenseId, merchantName, amount, expenseDate, employeeId, paymentMethod'
        });
        return;
      }

      const request: CategorizationRequest = {
        expenseId,
        organizationId,
        merchantName,
        description: description || '',
        amount: parseFloat(amount),
        expenseDate: new Date(expenseDate),
        employeeId,
        paymentMethod,
        location
      };

      const result = await this.categorizationService.categorizeExpense(request);

      res.json({
        success: true,
        data: result,
        message: 'Expense categorized successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to categorize expense'
      });
    }
  }

  async batchCategorizeExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { expenses } = req.body;

      if (!Array.isArray(expenses) || expenses.length === 0) {
        res.status(400).json({
          success: false,
          message: 'Expenses array is required and cannot be empty'
        });
        return;
      }

      const requests: CategorizationRequest[] = expenses.map(expense => ({
        expenseId: expense.expenseId,
        organizationId,
        merchantName: expense.merchantName,
        description: expense.description || '',
        amount: parseFloat(expense.amount),
        expenseDate: new Date(expense.expenseDate),
        employeeId: expense.employeeId,
        paymentMethod: expense.paymentMethod,
        location: expense.location
      }));

      const results = await this.categorizationService.batchCategorizeExpenses(requests);

      const summary = {
        total: results.length,
        autoApplied: results.filter(r => r.autoApplied).length,
        averageConfidence: results.reduce((sum, r) => sum + r.confidence, 0) / results.length,
        highConfidence: results.filter(r => r.confidence >= 80).length,
        lowConfidence: results.filter(r => r.confidence < 60).length
      };

      res.json({
        success: true,
        data: {
          results,
          summary
        },
        message: `Batch categorization completed: ${summary.autoApplied}/${summary.total} auto-applied`
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to batch categorize expenses'
      });
    }
  }

  async provideFeedback(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        expenseId,
        predictedCategoryId,
        actualCategoryId,
        userAction,
        confidence
      } = req.body;

      if (!expenseId || !predictedCategoryId || !actualCategoryId || !userAction) {
        res.status(400).json({
          success: false,
          message: 'Missing required fields: expenseId, predictedCategoryId, actualCategoryId, userAction'
        });
        return;
      }

      await this.categorizationService.provideFeedback({
        expenseId,
        predictedCategoryId,
        actualCategoryId,
        userAction,
        confidence: confidence || 0,
        timestamp: new Date()
      });

      res.json({
        success: true,
        message: 'Feedback provided successfully'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to provide feedback'
      });
    }
  }

  async getCategorizationAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { startDate, endDate } = req.query;

      const analytics = await this.categorizationService.getCategorizationAnalytics(
        organizationId,
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined
      );

      res.json({
        success: true,
        data: analytics,
        message: 'Categorization analytics retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve categorization analytics'
      });
    }
  }

  async trainModel(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        modelType = 'RANDOM_FOREST',
        hyperparameters = {},
        minTrainingSize = 100,
        confidenceThreshold = 80
      } = req.body;

      const configuration: ModelConfiguration = {
        organizationId,
        modelType,
        hyperparameters,
        featureWeights: {},
        minTrainingSize,
        retrainingThreshold: 0.8,
        autoRetraining: true,
        confidenceThreshold
      };

      const result = await this.mlModelService.trainModel(organizationId, configuration);

      res.json({
        success: true,
        data: result,
        message: 'Model trained successfully'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to train model'
      });
    }
  }

  async retrainModel(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const result = await this.categorizationService.retrainModel(organizationId);

      res.json({
        success: true,
        data: result,
        message: `Model retrained successfully. Accuracy improved by ${result.improvement.toFixed(2)}%`
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to retrain model'
      });
    }
  }

  async getModelMetrics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const metrics = await this.mlModelService.getModelMetrics(organizationId);

      if (!metrics) {
        res.status(404).json({
          success: false,
          message: 'No trained model found for organization'
        });
        return;
      }

      res.json({
        success: true,
        data: metrics,
        message: 'Model metrics retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve model metrics'
      });
    }
  }

  async createTrainingDataset(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const result = await this.mlModelService.createTrainingDataset(organizationId);

      res.json({
        success: true,
        data: result,
        message: 'Training dataset created successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to create training dataset'
      });
    }
  }

  async getCategorizationHistory(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        employeeId,
        categoryId,
        startDate,
        endDate,
        autoAppliedOnly,
        page = '1',
        limit = '20'
      } = req.query;

      // Build filter conditions
      const whereClause: any = { organizationId };

      if (employeeId) {
        whereClause.employeeId = employeeId;
      }

      if (categoryId) {
        whereClause.recommendedCategoryId = categoryId;
      }

      if (startDate || endDate) {
        whereClause.createdAt = {};
        if (startDate) {
          whereClause.createdAt.$gte = new Date(startDate as string);
        }
        if (endDate) {
          whereClause.createdAt.$lte = new Date(endDate as string);
        }
      }

      if (autoAppliedOnly === 'true') {
        whereClause.autoApplied = true;
      }

      const pagination = {
        page: parseInt(page as string),
        limit: parseInt(limit as string)
      };

      // Get categorization history
      const [categorizations, total] = await this.em.findAndCount('ExpenseCategorization', whereClause, {
        orderBy: { createdAt: 'DESC' },
        limit: pagination.limit,
        offset: (pagination.page - 1) * pagination.limit
      });

      res.json({
        success: true,
        data: {
          categorizations,
          pagination: {
            page: pagination.page,
            limit: pagination.limit,
            total,
            totalPages: Math.ceil(total / pagination.limit)
          }
        },
        message: 'Categorization history retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve categorization history'
      });
    }
  }

  async getCategoryPredictions(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        merchantName,
        description = '',
        amount,
        paymentMethod = 'CREDIT_CARD',
        employeeId
      } = req.query;

      if (!merchantName || !amount || !employeeId) {
        res.status(400).json({
          success: false,
          message: 'Missing required parameters: merchantName, amount, employeeId'
        });
        return;
      }

      // Create a temporary categorization request for prediction
      const request: CategorizationRequest = {
        expenseId: 'temp-' + Date.now(),
        organizationId,
        merchantName: merchantName as string,
        description: description as string,
        amount: parseFloat(amount as string),
        expenseDate: new Date(),
        employeeId: employeeId as string,
        paymentMethod: paymentMethod as string
      };

      const result = await this.categorizationService.categorizeExpense(request);

      // Return only the predictions, not the full result
      res.json({
        success: true,
        data: {
          recommendedCategory: {
            categoryId: result.recommendedCategoryId,
            categoryName: result.recommendedCategoryName,
            confidence: result.confidence
          },
          alternativeCategories: result.alternativeCategories,
          reasoning: result.reasoning
        },
        message: 'Category predictions retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to get category predictions'
      });
    }
  }

  async getModelStatus(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;

      const metrics = await this.mlModelService.getModelMetrics(organizationId);
      const analytics = await this.categorizationService.getCategorizationAnalytics(organizationId);

      const status = {
        hasTrainedModel: !!metrics,
        modelMetrics: metrics,
        lastTrainedAt: metrics?.lastTrainedAt,
        modelVersion: metrics?.modelVersion,
        totalCategorizations: analytics.totalCategorizations,
        autoAppliedRate: analytics.autoAppliedRate,
        accuracyRate: analytics.accuracyRate,
        averageConfidence: analytics.averageConfidence,
        needsRetraining: metrics ? metrics.accuracy < 0.8 : false,
        trainingDataSize: metrics?.trainingSize || 0
      };

      res.json({
        success: true,
        data: status,
        message: 'Model status retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve model status'
      });
    }
  }
}
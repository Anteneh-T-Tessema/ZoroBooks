import { EntityManager } from '@mikro-orm/core';
import { AuditLogService } from './AuditLogService';
import * as fs from 'fs/promises';
import * as path from 'path';

export interface TrainingData {
  id: string;
  organizationId: string;
  features: ExpenseFeatures;
  label: string; // Category ID
  labelName: string; // Category name for readability
  confidence: number;
  source: 'USER_CONFIRMED' | 'AUTO_APPROVED' | 'MANUAL_CORRECTION';
  createdAt: Date;
}

export interface ExpenseFeatures {
  // Text features
  merchantName: string;
  description: string;
  merchantCategory?: string;
  
  // Numerical features
  amount: number;
  normalizedAmount: number; // Amount normalized by organization's typical spending
  
  // Temporal features
  dayOfWeek: number; // 0-6
  hourOfDay: number; // 0-23
  monthOfYear: number; // 1-12
  isWeekend: boolean;
  isBusinessHours: boolean;
  
  // Location features (if available)
  merchantLocation?: {
    city?: string;
    state?: string;
    country?: string;
    coordinates?: { lat: number; lng: number };
  };
  
  // Payment features
  paymentMethod: string;
  
  // Contextual features
  employeeRole?: string;
  departmentId?: string;
  projectId?: string;
  
  // Derived features
  merchantNameTokens: string[]; // Tokenized merchant name
  descriptionTokens: string[]; // Tokenized description
  amountBucket: string; // 'LOW', 'MEDIUM', 'HIGH'
  
  // Historical features
  employeeHistoricalCategories?: string[]; // Categories this employee commonly uses
  merchantHistoricalCategory?: string; // Most common category for this merchant
}

export interface ModelPrediction {
  categoryId: string;
  categoryName: string;
  confidence: number;
  probability: number;
  reasoning: string[];
  alternativePredictions: Array<{
    categoryId: string;
    categoryName: string;
    confidence: number;
    probability: number;
  }>;
}

export interface ModelMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  confusionMatrix: number[][];
  categoryMetrics: Record<string, {
    precision: number;
    recall: number;
    f1Score: number;
    support: number;
  }>;
  trainingSize: number;
  testSize: number;
  lastTrainedAt: Date;
  modelVersion: string;
}

export interface ModelConfiguration {
  organizationId: string;
  modelType: 'NAIVE_BAYES' | 'RANDOM_FOREST' | 'NEURAL_NETWORK' | 'ENSEMBLE';
  hyperparameters: Record<string, any>;
  featureWeights: Record<string, number>;
  minTrainingSize: number;
  retrainingThreshold: number; // Accuracy threshold below which model should be retrained
  autoRetraining: boolean;
  confidenceThreshold: number; // Minimum confidence for auto-categorization
}

export class MLModelService {
  private auditLogService: AuditLogService;
  private modelsPath: string;
  private trainingDataCache: Map<string, TrainingData[]> = new Map();

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.modelsPath = path.join(process.cwd(), 'models', 'expense-categorization');
    this.ensureModelsDirectory();
  }

  async createTrainingDataset(organizationId: string): Promise<{
    trainingData: TrainingData[];
    statistics: {
      totalSamples: number;
      categoriesCount: number;
      categoryDistribution: Record<string, number>;
      averageConfidence: number;
      dataQuality: number;
    };
  }> {
    console.log(`Creating training dataset for organization: ${organizationId}`);

    // Get historical expense data
    const expenses = await this.em.find('Expense', {
      organizationId,
      status: { $in: ['APPROVED', 'PAID', 'REIMBURSED'] },
      categoryId: { $ne: null }
    }, {
      populate: ['category', 'employee'],
      limit: 10000, // Limit for performance
      orderBy: { createdAt: 'DESC' }
    });

    const trainingData: TrainingData[] = [];
    const categoryDistribution: Record<string, number> = {};
    let totalConfidence = 0;

    for (const expense of expenses) {
      // Extract features from expense
      const features = await this.extractFeatures(expense, organizationId);
      
      // Determine confidence based on source
      let confidence = 1.0;
      let source: TrainingData['source'] = 'USER_CONFIRMED';
      
      if (expense.customFields?.correctionSession) {
        confidence = 0.95; // High confidence for manually corrected
        source = 'MANUAL_CORRECTION';
      } else if (expense.policyViolations?.length === 0) {
        confidence = 0.9; // Good confidence for clean expenses
        source = 'AUTO_APPROVED';
      }

      const trainingItem: TrainingData = {
        id: this.generateId(),
        organizationId,
        features,
        label: expense.categoryId,
        labelName: expense.category?.name || 'Unknown',
        confidence,
        source,
        createdAt: expense.createdAt
      };

      trainingData.push(trainingItem);
      
      // Update statistics
      categoryDistribution[expense.categoryId] = (categoryDistribution[expense.categoryId] || 0) + 1;
      totalConfidence += confidence;
    }

    // Calculate data quality score
    const dataQuality = this.calculateDataQuality(trainingData, categoryDistribution);

    const statistics = {
      totalSamples: trainingData.length,
      categoriesCount: Object.keys(categoryDistribution).length,
      categoryDistribution,
      averageConfidence: trainingData.length > 0 ? totalConfidence / trainingData.length : 0,
      dataQuality
    };

    // Cache training data
    this.trainingDataCache.set(organizationId, trainingData);

    // Log dataset creation
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'ML_TRAINING_DATASET_CREATED',
      resource: 'ML_MODEL',
      resourceId: organizationId,
      details: {
        totalSamples: statistics.totalSamples,
        categoriesCount: statistics.categoriesCount,
        averageConfidence: statistics.averageConfidence,
        dataQuality: statistics.dataQuality
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'ML_TRAINING',
      success: true
    });

    return { trainingData, statistics };
  }

  async trainModel(
    organizationId: string,
    configuration: ModelConfiguration
  ): Promise<{
    modelId: string;
    metrics: ModelMetrics;
    trainingTime: number;
  }> {
    const startTime = Date.now();
    console.log(`Training ML model for organization: ${organizationId}`);

    // Get or create training dataset
    let trainingData = this.trainingDataCache.get(organizationId);
    if (!trainingData) {
      const dataset = await this.createTrainingDataset(organizationId);
      trainingData = dataset.trainingData;
    }

    if (trainingData.length < configuration.minTrainingSize) {
      throw new Error(`Insufficient training data. Need at least ${configuration.minTrainingSize} samples, got ${trainingData.length}`);
    }

    // Split data into training and test sets
    const { trainingSet, testSet } = this.splitTrainingData(trainingData, 0.8);

    // Train model based on configuration
    const model = await this.trainModelByType(configuration.modelType, trainingSet, configuration);

    // Evaluate model
    const metrics = await this.evaluateModel(model, testSet, organizationId);

    // Save model
    const modelId = await this.saveModel(model, organizationId, configuration, metrics);

    const trainingTime = Date.now() - startTime;

    // Log model training
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'ML_MODEL_TRAINED',
      resource: 'ML_MODEL',
      resourceId: modelId,
      details: {
        modelType: configuration.modelType,
        trainingSize: trainingSet.length,
        testSize: testSet.length,
        accuracy: metrics.accuracy,
        trainingTime,
        modelVersion: metrics.modelVersion
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'ML_TRAINING',
      success: true
    });

    return { modelId, metrics, trainingTime };
  }

  async predictCategory(
    features: ExpenseFeatures,
    organizationId: string
  ): Promise<ModelPrediction> {
    // Load model for organization
    const model = await this.loadModel(organizationId);
    if (!model) {
      throw new Error('No trained model found for organization');
    }

    // Make prediction
    const prediction = await this.makePrediction(model, features);

    // Log prediction
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'ML_PREDICTION_MADE',
      resource: 'ML_MODEL',
      resourceId: model.id,
      details: {
        predictedCategory: prediction.categoryId,
        confidence: prediction.confidence,
        merchantName: features.merchantName,
        amount: features.amount
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'ML_PREDICTION',
      success: true
    });

    return prediction;
  }

  async updateModelWithFeedback(
    organizationId: string,
    expenseId: string,
    predictedCategoryId: string,
    actualCategoryId: string,
    userFeedback: 'CORRECT' | 'INCORRECT',
    features: ExpenseFeatures
  ): Promise<void> {
    // Add feedback to training data
    const feedbackData: TrainingData = {
      id: this.generateId(),
      organizationId,
      features,
      label: actualCategoryId,
      labelName: '', // Will be populated from category lookup
      confidence: userFeedback === 'CORRECT' ? 1.0 : 0.8,
      source: 'USER_CONFIRMED',
      createdAt: new Date()
    };

    // Update cached training data
    const cachedData = this.trainingDataCache.get(organizationId) || [];
    cachedData.push(feedbackData);
    this.trainingDataCache.set(organizationId, cachedData);

    // Check if model needs retraining
    const shouldRetrain = await this.shouldRetrainModel(organizationId, userFeedback === 'INCORRECT');
    
    if (shouldRetrain) {
      console.log(`Triggering model retraining for organization: ${organizationId}`);
      // In a production system, this would trigger an async retraining job
      // For now, we'll just log the need for retraining
    }

    // Log feedback
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'ML_FEEDBACK_RECEIVED',
      resource: 'ML_MODEL',
      resourceId: expenseId,
      details: {
        predictedCategory: predictedCategoryId,
        actualCategory: actualCategoryId,
        feedback: userFeedback,
        shouldRetrain
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'ML_FEEDBACK',
      success: true
    });
  }

  async getModelMetrics(organizationId: string): Promise<ModelMetrics | null> {
    const model = await this.loadModel(organizationId);
    return model?.metrics || null;
  }

  async retrainModel(organizationId: string): Promise<{
    success: boolean;
    newMetrics: ModelMetrics;
    improvement: number;
  }> {
    const oldModel = await this.loadModel(organizationId);
    const oldAccuracy = oldModel?.metrics.accuracy || 0;

    // Get current configuration or use defaults
    const configuration: ModelConfiguration = oldModel?.configuration || {
      organizationId,
      modelType: 'RANDOM_FOREST',
      hyperparameters: {},
      featureWeights: {},
      minTrainingSize: 100,
      retrainingThreshold: 0.8,
      autoRetraining: true,
      confidenceThreshold: 0.7
    };

    // Retrain model
    const { metrics: newMetrics } = await this.trainModel(organizationId, configuration);
    
    const improvement = newMetrics.accuracy - oldAccuracy;

    return {
      success: true,
      newMetrics,
      improvement
    };
  }

  private async extractFeatures(expense: any, organizationId: string): Promise<ExpenseFeatures> {
    const expenseDate = new Date(expense.expenseDate);
    
    // Get organization's spending statistics for normalization
    const orgStats = await this.getOrganizationSpendingStats(organizationId);
    
    const features: ExpenseFeatures = {
      merchantName: expense.merchantName || '',
      description: expense.description || '',
      merchantCategory: expense.merchantCategory,
      amount: expense.baseAmount,
      normalizedAmount: expense.baseAmount / (orgStats.averageAmount || 1),
      dayOfWeek: expenseDate.getDay(),
      hourOfDay: expenseDate.getHours(),
      monthOfYear: expenseDate.getMonth() + 1,
      isWeekend: expenseDate.getDay() === 0 || expenseDate.getDay() === 6,
      isBusinessHours: expenseDate.getHours() >= 9 && expenseDate.getHours() <= 17,
      paymentMethod: expense.paymentMethod || 'UNKNOWN',
      employeeRole: expense.employee?.role,
      departmentId: expense.employee?.departmentId,
      projectId: expense.projectId,
      merchantNameTokens: this.tokenize(expense.merchantName || ''),
      descriptionTokens: this.tokenize(expense.description || ''),
      amountBucket: this.getAmountBucket(expense.baseAmount, orgStats),
      employeeHistoricalCategories: await this.getEmployeeHistoricalCategories(expense.employeeId, organizationId),
      merchantHistoricalCategory: await this.getMerchantHistoricalCategory(expense.merchantName, organizationId)
    };

    return features;
  }

  private async trainModelByType(
    modelType: ModelConfiguration['modelType'],
    trainingData: TrainingData[],
    configuration: ModelConfiguration
  ): Promise<any> {
    switch (modelType) {
      case 'NAIVE_BAYES':
        return await this.trainNaiveBayesModel(trainingData, configuration);
      case 'RANDOM_FOREST':
        return await this.trainRandomForestModel(trainingData, configuration);
      case 'NEURAL_NETWORK':
        return await this.trainNeuralNetworkModel(trainingData, configuration);
      case 'ENSEMBLE':
        return await this.trainEnsembleModel(trainingData, configuration);
      default:
        throw new Error(`Unsupported model type: ${modelType}`);
    }
  }

  private async trainNaiveBayesModel(trainingData: TrainingData[], configuration: ModelConfiguration): Promise<any> {
    // Simplified Naive Bayes implementation
    const model = {
      type: 'NAIVE_BAYES',
      id: this.generateId(),
      categoryPriors: new Map<string, number>(),
      featureProbabilities: new Map<string, Map<string, number>>(),
      vocabulary: new Set<string>(),
      configuration
    };

    // Calculate category priors
    const categoryCounts = new Map<string, number>();
    trainingData.forEach(item => {
      categoryCounts.set(item.label, (categoryCounts.get(item.label) || 0) + 1);
    });

    const totalSamples = trainingData.length;
    categoryCounts.forEach((count, category) => {
      model.categoryPriors.set(category, count / totalSamples);
    });

    // Calculate feature probabilities
    const categoryFeatures = new Map<string, Map<string, number>>();
    
    trainingData.forEach(item => {
      if (!categoryFeatures.has(item.label)) {
        categoryFeatures.set(item.label, new Map());
      }
      
      const features = categoryFeatures.get(item.label)!;
      
      // Process text features
      [...item.features.merchantNameTokens, ...item.features.descriptionTokens].forEach(token => {
        model.vocabulary.add(token);
        features.set(token, (features.get(token) || 0) + 1);
      });
      
      // Process categorical features
      features.set(`payment_${item.features.paymentMethod}`, (features.get(`payment_${item.features.paymentMethod}`) || 0) + 1);
      features.set(`amount_bucket_${item.features.amountBucket}`, (features.get(`amount_bucket_${item.features.amountBucket}`) || 0) + 1);
    });

    // Convert counts to probabilities with Laplace smoothing
    categoryFeatures.forEach((features, category) => {
      const categoryCount = categoryCounts.get(category) || 1;
      const featureProbs = new Map<string, number>();
      
      model.vocabulary.forEach(feature => {
        const count = features.get(feature) || 0;
        featureProbs.set(feature, (count + 1) / (categoryCount + model.vocabulary.size));
      });
      
      model.featureProbabilities.set(category, featureProbs);
    });

    return model;
  }

  private async trainRandomForestModel(trainingData: TrainingData[], configuration: ModelConfiguration): Promise<any> {
    // Simplified Random Forest implementation
    const model = {
      type: 'RANDOM_FOREST',
      id: this.generateId(),
      trees: [],
      featureImportance: new Map<string, number>(),
      configuration
    };

    // In a real implementation, this would use a proper ML library like scikit-learn via Python bridge
    // For now, we'll create a mock model structure
    const numTrees = configuration.hyperparameters.numTrees || 10;
    
    for (let i = 0; i < numTrees; i++) {
      const tree = await this.trainDecisionTree(trainingData, configuration);
      model.trees.push(tree);
    }

    return model;
  }

  private async trainNeuralNetworkModel(trainingData: TrainingData[], configuration: ModelConfiguration): Promise<any> {
    // Mock neural network model
    const model = {
      type: 'NEURAL_NETWORK',
      id: this.generateId(),
      layers: [
        { type: 'input', size: 100 },
        { type: 'hidden', size: 50, activation: 'relu' },
        { type: 'hidden', size: 25, activation: 'relu' },
        { type: 'output', size: 10, activation: 'softmax' }
      ],
      weights: new Map<string, number[]>(),
      configuration
    };

    // In a real implementation, this would train an actual neural network
    return model;
  }

  private async trainEnsembleModel(trainingData: TrainingData[], configuration: ModelConfiguration): Promise<any> {
    // Train multiple models and combine them
    const naiveBayes = await this.trainNaiveBayesModel(trainingData, configuration);
    const randomForest = await this.trainRandomForestModel(trainingData, configuration);

    const model = {
      type: 'ENSEMBLE',
      id: this.generateId(),
      models: [naiveBayes, randomForest],
      weights: [0.4, 0.6], // Random Forest gets higher weight
      configuration
    };

    return model;
  }

  private async trainDecisionTree(trainingData: TrainingData[], configuration: ModelConfiguration): Promise<any> {
    // Simplified decision tree implementation
    return {
      type: 'DECISION_TREE',
      root: this.buildDecisionTreeNode(trainingData, 0, configuration.hyperparameters.maxDepth || 10)
    };
  }

  private buildDecisionTreeNode(data: TrainingData[], depth: number, maxDepth: number): any {
    // Simplified decision tree node building
    if (depth >= maxDepth || data.length < 5) {
      // Leaf node - return most common category
      const categoryCounts = new Map<string, number>();
      data.forEach(item => {
        categoryCounts.set(item.label, (categoryCounts.get(item.label) || 0) + 1);
      });
      
      let maxCategory = '';
      let maxCount = 0;
      categoryCounts.forEach((count, category) => {
        if (count > maxCount) {
          maxCount = count;
          maxCategory = category;
        }
      });
      
      return {
        type: 'leaf',
        prediction: maxCategory,
        confidence: maxCount / data.length
      };
    }

    // Internal node - find best split
    return {
      type: 'internal',
      feature: 'merchantName', // Simplified - would normally find best feature
      threshold: 'contains_restaurant',
      left: this.buildDecisionTreeNode(data.slice(0, Math.floor(data.length / 2)), depth + 1, maxDepth),
      right: this.buildDecisionTreeNode(data.slice(Math.floor(data.length / 2)), depth + 1, maxDepth)
    };
  }

  private async evaluateModel(model: any, testData: TrainingData[], organizationId: string): Promise<ModelMetrics> {
    let correctPredictions = 0;
    const categoryMetrics = new Map<string, { tp: number; fp: number; fn: number }>();
    const confusionMatrix: number[][] = [];

    // Initialize category metrics
    const categories = [...new Set(testData.map(item => item.label))];
    categories.forEach(category => {
      categoryMetrics.set(category, { tp: 0, fp: 0, fn: 0 });
    });

    // Make predictions and calculate metrics
    for (const testItem of testData) {
      const prediction = await this.makePrediction(model, testItem.features);
      const predicted = prediction.categoryId;
      const actual = testItem.label;

      if (predicted === actual) {
        correctPredictions++;
        const metrics = categoryMetrics.get(actual)!;
        metrics.tp++;
      } else {
        const actualMetrics = categoryMetrics.get(actual)!;
        actualMetrics.fn++;
        
        if (categoryMetrics.has(predicted)) {
          const predictedMetrics = categoryMetrics.get(predicted)!;
          predictedMetrics.fp++;
        }
      }
    }

    const accuracy = correctPredictions / testData.length;

    // Calculate per-category metrics
    const categoryResults: Record<string, any> = {};
    let totalPrecision = 0;
    let totalRecall = 0;
    let totalF1 = 0;

    categoryMetrics.forEach((metrics, category) => {
      const precision = metrics.tp / (metrics.tp + metrics.fp) || 0;
      const recall = metrics.tp / (metrics.tp + metrics.fn) || 0;
      const f1Score = 2 * (precision * recall) / (precision + recall) || 0;

      categoryResults[category] = {
        precision,
        recall,
        f1Score,
        support: metrics.tp + metrics.fn
      };

      totalPrecision += precision;
      totalRecall += recall;
      totalF1 += f1Score;
    });

    const numCategories = categories.length;

    return {
      accuracy,
      precision: totalPrecision / numCategories,
      recall: totalRecall / numCategories,
      f1Score: totalF1 / numCategories,
      confusionMatrix,
      categoryMetrics: categoryResults,
      trainingSize: 0, // Will be set by caller
      testSize: testData.length,
      lastTrainedAt: new Date(),
      modelVersion: `v${Date.now()}`
    };
  }

  private async makePrediction(model: any, features: ExpenseFeatures): Promise<ModelPrediction> {
    switch (model.type) {
      case 'NAIVE_BAYES':
        return this.predictNaiveBayes(model, features);
      case 'RANDOM_FOREST':
        return this.predictRandomForest(model, features);
      case 'NEURAL_NETWORK':
        return this.predictNeuralNetwork(model, features);
      case 'ENSEMBLE':
        return this.predictEnsemble(model, features);
      default:
        throw new Error(`Unsupported model type: ${model.type}`);
    }
  }

  private predictNaiveBayes(model: any, features: ExpenseFeatures): ModelPrediction {
    const scores = new Map<string, number>();
    
    model.categoryPriors.forEach((prior: number, category: string) => {
      let score = Math.log(prior);
      
      // Add feature probabilities
      const featureProbs = model.featureProbabilities.get(category);
      if (featureProbs) {
        [...features.merchantNameTokens, ...features.descriptionTokens].forEach(token => {
          const prob = featureProbs.get(token) || (1 / (model.vocabulary.size + 1));
          score += Math.log(prob);
        });
        
        // Add categorical features
        const paymentProb = featureProbs.get(`payment_${features.paymentMethod}`) || 0.001;
        score += Math.log(paymentProb);
        
        const amountProb = featureProbs.get(`amount_bucket_${features.amountBucket}`) || 0.001;
        score += Math.log(amountProb);
      }
      
      scores.set(category, score);
    });

    // Find best prediction
    let bestCategory = '';
    let bestScore = -Infinity;
    scores.forEach((score, category) => {
      if (score > bestScore) {
        bestScore = score;
        bestCategory = category;
      }
    });

    // Convert log scores to probabilities
    const maxScore = Math.max(...Array.from(scores.values()));
    const expScores = new Map<string, number>();
    let totalExp = 0;
    
    scores.forEach((score, category) => {
      const expScore = Math.exp(score - maxScore);
      expScores.set(category, expScore);
      totalExp += expScore;
    });

    const probability = expScores.get(bestCategory)! / totalExp;
    const confidence = Math.min(100, probability * 100);

    // Get alternative predictions
    const alternatives = Array.from(expScores.entries())
      .filter(([category]) => category !== bestCategory)
      .map(([categoryId, expScore]) => ({
        categoryId,
        categoryName: categoryId, // Would lookup actual name
        confidence: Math.min(100, (expScore / totalExp) * 100),
        probability: expScore / totalExp
      }))
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3);

    return {
      categoryId: bestCategory,
      categoryName: bestCategory, // Would lookup actual name
      confidence,
      probability,
      reasoning: [
        `Merchant name tokens: ${features.merchantNameTokens.join(', ')}`,
        `Payment method: ${features.paymentMethod}`,
        `Amount bucket: ${features.amountBucket}`
      ],
      alternativePredictions: alternatives
    };
  }

  private predictRandomForest(model: any, features: ExpenseFeatures): ModelPrediction {
    // Aggregate predictions from all trees
    const votes = new Map<string, number>();
    
    model.trees.forEach((tree: any) => {
      const prediction = this.predictDecisionTree(tree, features);
      votes.set(prediction.category, (votes.get(prediction.category) || 0) + prediction.confidence);
    });

    // Find majority vote
    let bestCategory = '';
    let bestScore = 0;
    votes.forEach((score, category) => {
      if (score > bestScore) {
        bestScore = score;
        bestCategory = category;
      }
    });

    const confidence = (bestScore / model.trees.length) * 100;

    return {
      categoryId: bestCategory,
      categoryName: bestCategory,
      confidence,
      probability: bestScore / model.trees.length,
      reasoning: [`Random Forest consensus from ${model.trees.length} trees`],
      alternativePredictions: []
    };
  }

  private predictDecisionTree(tree: any, features: ExpenseFeatures): { category: string; confidence: number } {
    let node = tree.root;
    
    while (node.type === 'internal') {
      // Simplified decision logic
      if (features.merchantName.toLowerCase().includes('restaurant')) {
        node = node.left;
      } else {
        node = node.right;
      }
    }
    
    return {
      category: node.prediction,
      confidence: node.confidence
    };
  }

  private predictNeuralNetwork(model: any, features: ExpenseFeatures): ModelPrediction {
    // Mock neural network prediction
    return {
      categoryId: 'meals',
      categoryName: 'Meals & Entertainment',
      confidence: 85,
      probability: 0.85,
      reasoning: ['Neural network prediction based on learned patterns'],
      alternativePredictions: []
    };
  }

  private predictEnsemble(model: any, features: ExpenseFeatures): ModelPrediction {
    const predictions: ModelPrediction[] = [];
    
    // Get predictions from all models
    for (let i = 0; i < model.models.length; i++) {
      const subModel = model.models[i];
      const weight = model.weights[i];
      const prediction = await this.makePrediction(subModel, features);
      prediction.confidence *= weight;
      predictions.push(prediction);
    }

    // Combine predictions (simplified weighted average)
    const categoryScores = new Map<string, number>();
    predictions.forEach(pred => {
      categoryScores.set(pred.categoryId, (categoryScores.get(pred.categoryId) || 0) + pred.confidence);
    });

    let bestCategory = '';
    let bestScore = 0;
    categoryScores.forEach((score, category) => {
      if (score > bestScore) {
        bestScore = score;
        bestCategory = category;
      }
    });

    return {
      categoryId: bestCategory,
      categoryName: bestCategory,
      confidence: bestScore,
      probability: bestScore / 100,
      reasoning: ['Ensemble prediction combining multiple models'],
      alternativePredictions: []
    };
  }

  private splitTrainingData(data: TrainingData[], trainRatio: number): {
    trainingSet: TrainingData[];
    testSet: TrainingData[];
  } {
    const shuffled = [...data].sort(() => Math.random() - 0.5);
    const splitIndex = Math.floor(shuffled.length * trainRatio);
    
    return {
      trainingSet: shuffled.slice(0, splitIndex),
      testSet: shuffled.slice(splitIndex)
    };
  }

  private calculateDataQuality(trainingData: TrainingData[], categoryDistribution: Record<string, number>): number {
    let qualityScore = 100;

    // Check for class imbalance
    const totalSamples = trainingData.length;
    const categories = Object.keys(categoryDistribution);
    const avgSamplesPerCategory = totalSamples / categories.length;
    
    let imbalanceScore = 0;
    categories.forEach(category => {
      const ratio = categoryDistribution[category] / avgSamplesPerCategory;
      if (ratio < 0.1 || ratio > 10) {
        imbalanceScore += 10; // Penalize severe imbalance
      } else if (ratio < 0.5 || ratio > 2) {
        imbalanceScore += 5; // Penalize moderate imbalance
      }
    });

    qualityScore -= Math.min(30, imbalanceScore);

    // Check for minimum samples per category
    const minSamples = Math.min(...Object.values(categoryDistribution));
    if (minSamples < 5) {
      qualityScore -= 20;
    } else if (minSamples < 10) {
      qualityScore -= 10;
    }

    // Check average confidence
    const avgConfidence = trainingData.reduce((sum, item) => sum + item.confidence, 0) / trainingData.length;
    if (avgConfidence < 0.7) {
      qualityScore -= 15;
    } else if (avgConfidence < 0.8) {
      qualityScore -= 10;
    }

    return Math.max(0, qualityScore);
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

  private async getEmployeeHistoricalCategories(employeeId: string, organizationId: string): Promise<string[]> {
    // Mock implementation
    return ['meals', 'travel', 'office_supplies'];
  }

  private async getMerchantHistoricalCategory(merchantName: string, organizationId: string): Promise<string | undefined> {
    // Mock implementation
    if (merchantName?.toLowerCase().includes('starbucks')) return 'meals';
    if (merchantName?.toLowerCase().includes('uber')) return 'travel';
    return undefined;
  }

  private async shouldRetrainModel(organizationId: string, wasIncorrect: boolean): Promise<boolean> {
    // Simple retraining logic - in production, this would be more sophisticated
    if (wasIncorrect) {
      const model = await this.loadModel(organizationId);
      if (model && model.metrics.accuracy < 0.8) {
        return true;
      }
    }
    return false;
  }

  private async saveModel(model: any, organizationId: string, configuration: ModelConfiguration, metrics: ModelMetrics): Promise<string> {
    const modelData = {
      id: model.id,
      organizationId,
      model,
      configuration,
      metrics,
      createdAt: new Date()
    };

    // In production, this would save to a proper model store
    const modelPath = path.join(this.modelsPath, `${organizationId}.json`);
    await fs.writeFile(modelPath, JSON.stringify(modelData, null, 2));

    return model.id;
  }

  private async loadModel(organizationId: string): Promise<any> {
    try {
      const modelPath = path.join(this.modelsPath, `${organizationId}.json`);
      const modelData = await fs.readFile(modelPath, 'utf-8');
      return JSON.parse(modelData);
    } catch (error) {
      return null;
    }
  }

  private async ensureModelsDirectory(): Promise<void> {
    try {
      await fs.access(this.modelsPath);
    } catch {
      await fs.mkdir(this.modelsPath, { recursive: true });
    }
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
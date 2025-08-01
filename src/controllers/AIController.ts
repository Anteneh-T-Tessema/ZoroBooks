import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { AICategorizationService, LearningData } from '../services/AICategorizationService';
const { body, param, query, validationResult } = require('express-validator');

export class AIController {
  constructor(private em: EntityManager) {}

  /**
   * Validation rules for categorizing transaction
   */
  static categorizeTransactionValidation = [
    param('transactionId').isUUID().withMessage('Valid transaction ID is required')
  ];

  /**
   * Validation rules for approving suggestion
   */
  static approveSuggestionValidation = [
    param('suggestionId').isUUID().withMessage('Valid suggestion ID is required'),
    body('approved').isBoolean().withMessage('Approved status must be boolean'),
    body('feedback').optional().isString().withMessage('Feedback must be a string')
  ];

  /**
   * Validation rules for bulk categorization
   */
  static bulkCategorizeValidation = [
    body('transactionIds').isArray({ min: 1 }).withMessage('At least one transaction ID is required'),
    body('transactionIds.*').isUUID().withMessage('All transaction IDs must be valid UUIDs')
  ];

  /**
   * Categorize a bank transaction using AI
   */
  categorizeTransaction = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      const { transactionId } = req.params;

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const aiService = new AICategorizationService(this.em.fork());
      const suggestion = await aiService.categorizeTransaction(transactionId);
      
      res.json({
        message: 'Transaction categorized successfully',
        suggestion
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to categorize transaction' 
      });
    }
  };

  /**
   * Get AI suggestions for organization
   */
  getAISuggestions = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const status = req.query.status as string;
      const minConfidence = req.query.minConfidence ? parseFloat(req.query.minConfidence as string) : undefined;
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;

      const aiService = new AICategorizationService(this.em.fork());
      const suggestions = await aiService.getAISuggestions(
        req.organization.id,
        { status, minConfidence, page, limit }
      );
      
      res.json(suggestions);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch AI suggestions' 
      });
    }
  };

  /**
   * Get AI suggestion by ID
   */
  getAISuggestion = async (req: Request, res: Response): Promise<void> => {
    try {
      const { suggestionId } = req.params;

      if (!suggestionId) {
        res.status(400).json({ error: 'Suggestion ID is required' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const aiService = new AICategorizationService(this.em.fork());
      const suggestion = await aiService.getAISuggestionById(suggestionId);
      
      if (!suggestion || suggestion.bankTransaction.bankConnection.organization.id !== req.organization.id) {
        res.status(404).json({ error: 'AI suggestion not found' });
        return;
      }
      
      res.json(suggestion);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch AI suggestion' 
      });
    }
  };

  /**
   * Approve or reject AI suggestion
   */
  approveSuggestion = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      const { suggestionId } = req.params;
      const { approved, feedback } = req.body;

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const learningData: LearningData = {
        suggestionId,
        approved,
        feedback
      };

      const aiService = new AICategorizationService(this.em.fork());
      const result = await aiService.approveSuggestion(learningData);
      
      res.json({
        message: approved ? 'Suggestion approved and journal entry created' : 'Suggestion rejected',
        result
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to process suggestion approval' 
      });
    }
  };

  /**
   * Bulk categorize multiple transactions
   */
  bulkCategorize = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      const { transactionIds } = req.body;

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const aiService = new AICategorizationService(this.em.fork());
      const results = await aiService.bulkCategorizeTransactions(transactionIds);
      
      res.json({
        message: 'Bulk categorization completed',
        results
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to bulk categorize transactions' 
      });
    }
  };

  /**
   * Get categorization statistics
   */
  getCategorizationStats = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const startDate = req.query.startDate as string;
      const endDate = req.query.endDate as string;

      const aiService = new AICategorizationService(this.em.fork());
      const stats = await aiService.getCategorizationStats(
        req.organization.id,
        startDate ? new Date(startDate) : undefined,
        endDate ? new Date(endDate) : undefined
      );
      
      res.json(stats);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch categorization statistics' 
      });
    }
  };

  /**
   * Get learning insights
   */
  getLearningInsights = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const aiService = new AICategorizationService(this.em.fork());
      const insights = await aiService.getLearningInsights(req.organization.id);
      
      res.json(insights);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch learning insights' 
      });
    }
  };

  /**
   * Update categorization rules
   */
  updateCategorizationRules = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const { rules } = req.body;

      if (!rules || !Array.isArray(rules)) {
        res.status(400).json({ error: 'Valid rules array is required' });
        return;
      }

      const aiService = new AICategorizationService(this.em.fork());
      const updatedRules = await aiService.updateCategorizationRules(req.organization.id, rules);
      
      res.json({
        message: 'Categorization rules updated successfully',
        rules: updatedRules
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to update categorization rules' 
      });
    }
  };

  /**
   * Get pending suggestions that need review
   */
  getPendingSuggestions = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const limit = parseInt(req.query.limit as string) || 10;

      const aiService = new AICategorizationService(this.em.fork());
      const suggestions = await aiService.getPendingSuggestions(req.organization.id, limit);
      
      res.json(suggestions);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch pending suggestions' 
      });
    }
  };
}
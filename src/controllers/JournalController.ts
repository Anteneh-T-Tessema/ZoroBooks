import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { JournalService, CreateJournalEntryData, JournalEntryLineData } from '../services/JournalService';
const { body, param, query, validationResult } = require('express-validator');

export class JournalController {
  constructor(private em: EntityManager) {}

  /**
   * Validation rules for creating journal entry
   */
  static createJournalEntryValidation = [
    body('description').isLength({ min: 1 }).withMessage('Description is required'),
    body('entryDate').isISO8601().withMessage('Valid entry date is required'),
    body('referenceNumber').optional().isString().withMessage('Reference number must be a string'),
    body('lines').isArray({ min: 2 }).withMessage('At least 2 journal entry lines are required'),
    body('lines.*.accountId').isUUID().withMessage('Valid account ID is required for each line'),
    body('lines.*.debitAmount').optional().isNumeric().withMessage('Debit amount must be numeric'),
    body('lines.*.creditAmount').optional().isNumeric().withMessage('Credit amount must be numeric'),
    body('lines.*.description').optional().isString().withMessage('Line description must be a string')
  ];

  /**
   * Validation rules for posting journal entry
   */
  static postJournalEntryValidation = [
    param('entryId').isUUID().withMessage('Valid entry ID is required')
  ];

  /**
   * Validation rules for reversing journal entry
   */
  static reverseJournalEntryValidation = [
    param('entryId').isUUID().withMessage('Valid entry ID is required'),
    body('reversalReason').isLength({ min: 1 }).withMessage('Reversal reason is required')
  ];

  /**
   * Create journal entry
   */
  createJournalEntry = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const entryData: CreateJournalEntryData = req.body;

      const journalService = new JournalService(this.em.fork());
      const entry = await journalService.createJournalEntry(
        req.organization.id,
        req.user!.id,
        entryData
      );
      
      res.status(201).json(entry);
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to create journal entry' 
      });
    }
  };

  /**
   * Get journal entries with pagination
   */
  getJournalEntries = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 20;
      const status = req.query.status as string;
      const startDate = req.query.startDate as string;
      const endDate = req.query.endDate as string;

      const journalService = new JournalService(this.em.fork());
      const entries = await journalService.getJournalEntries(
        req.organization.id,
        { page, limit, status, startDate, endDate }
      );
      
      res.json(entries);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch journal entries' 
      });
    }
  };

  /**
   * Get journal entry by ID
   */
  getJournalEntry = async (req: Request, res: Response): Promise<void> => {
    try {
      const { entryId } = req.params;

      if (!entryId) {
        res.status(400).json({ error: 'Entry ID is required' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const journalService = new JournalService(this.em.fork());
      const entry = await journalService.getJournalEntry(entryId);
      
      if (!entry || entry.organization.id !== req.organization.id) {
        res.status(404).json({ error: 'Journal entry not found' });
        return;
      }
      
      res.json(entry);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch journal entry' 
      });
    }
  };

  /**
   * Post journal entry
   */
  postJournalEntry = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      const { entryId } = req.params;

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const journalService = new JournalService(this.em.fork());
      const entry = await journalService.postEntry(entryId);
      
      res.json({
        message: 'Journal entry posted successfully',
        entry
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to post journal entry' 
      });
    }
  };

  /**
   * Reverse journal entry
   */
  reverseJournalEntry = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      const { entryId } = req.params;
      const { reversalReason } = req.body;

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const journalService = new JournalService(this.em.fork());
      const reversalEntry = await journalService.reverseEntry(entryId, reversalReason, req.user!.id);
      
      res.json({
        message: 'Journal entry reversed successfully',
        reversalEntry
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to reverse journal entry' 
      });
    }
  };

  /**
   * Get trial balance
   */
  getTrialBalance = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const asOfDate = req.query.asOfDate as string;

      if (!asOfDate) {
        res.status(400).json({ error: 'As of date is required' });
        return;
      }

      const journalService = new JournalService(this.em.fork());
      const trialBalance = await journalService.getTrialBalance(
        req.organization.id,
        asOfDate
      );
      
      res.json(trialBalance);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to generate trial balance' 
      });
    }
  };

  /**
   * Get general ledger entries for an account
   */
  getGeneralLedgerEntries = async (req: Request, res: Response): Promise<void> => {
    try {
      const { accountId } = req.params;

      if (!accountId) {
        res.status(400).json({ error: 'Account ID is required' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const startDate = req.query.startDate as string;
      const endDate = req.query.endDate as string;
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;

      const journalService = new JournalService(this.em.fork());
      const entries = await journalService.getGeneralLedgerEntries(
        accountId,
        { startDate, endDate, page, limit }
      );
      
      res.json(entries);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch general ledger entries' 
      });
    }
  };

  /**
   * Validate journal entry before posting
   */
  validateJournalEntry = async (req: Request, res: Response): Promise<void> => {
    try {
      const { entryId } = req.params;

      if (!entryId) {
        res.status(400).json({ error: 'Entry ID is required' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const journalService = new JournalService(this.em.fork());
      const validation = await journalService.validateJournalEntry(entryId);
      
      res.json(validation);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to validate journal entry' 
      });
    }
  };
}
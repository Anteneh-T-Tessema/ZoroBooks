import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { AccountService, CreateAccountData } from '../services/AccountService';
import { ChartOfAccount } from '../models/ChartOfAccount';
const { body, param, validationResult } = require('express-validator');

export class AccountController {
  constructor(private em: EntityManager) {}

  /**
   * Validation rules for creating account
   */
  static createAccountValidation = [
    body('accountName').isLength({ min: 1 }).withMessage('Account name is required'),
    body('accountType').isIn(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']).withMessage('Invalid account type'),
    body('accountCode').optional().isString().withMessage('Account code must be a string'),
    body('accountNumber').optional().isString().withMessage('Account number must be a string'),
    body('parentAccountId').optional().isUUID().withMessage('Parent account ID must be a valid UUID')
  ];

  /**
   * Validation rules for updating account
   */
  static updateAccountValidation = [
    param('accountId').isUUID().withMessage('Valid account ID is required'),
    body('accountName').optional().isLength({ min: 1 }).withMessage('Account name cannot be empty'),
    body('accountCode').optional().isString().withMessage('Account code must be a string'),
    body('isActive').optional().isBoolean().withMessage('isActive must be a boolean')
  ];

  /**
   * Get chart of accounts for organization
   */
  getChartOfAccounts = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const accountService = new AccountService(this.em.fork());
      const accounts = await accountService.getAccountsByOrganization(req.organization.id);
      
      res.json(accounts);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch chart of accounts' 
      });
    }
  };

  /**
   * Get account hierarchy
   */
  getAccountHierarchy = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const accountService = new AccountService(this.em.fork());
      const hierarchy = await accountService.getAccountHierarchy(req.organization.id);
      
      res.json(hierarchy);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch account hierarchy' 
      });
    }
  };

  /**
   * Create default chart of accounts
   */
  createDefaultChartOfAccounts = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const { businessType = 'general' } = req.body;
      const accountService = new AccountService(this.em.fork());
      
      const accounts = await accountService.createDefaultChartOfAccounts(
        req.organization.id, 
        businessType
      );
      
      res.status(201).json({
        message: 'Default chart of accounts created successfully',
        accounts
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to create default chart of accounts' 
      });
    }
  };

  /**
   * Add new account
   */
  addAccount = async (req: Request, res: Response): Promise<void> => {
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

      const accountData: CreateAccountData = req.body;

      const accountService = new AccountService(this.em.fork());
      const account = await accountService.addAccount(req.organization.id, accountData);
      
      res.status(201).json(account);
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to create account' 
      });
    }
  };

  /**
   * Update account
   */
  updateAccount = async (req: Request, res: Response): Promise<void> => {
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

      const { accountId } = req.params;
      const updateData = req.body;

      const accountService = new AccountService(this.em.fork());
      const account = await accountService.updateAccount(accountId, updateData);
      
      res.json(account);
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to update account' 
      });
    }
  };

  /**
   * Deactivate account
   */
  deactivateAccount = async (req: Request, res: Response): Promise<void> => {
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

      const accountService = new AccountService(this.em.fork());
      await accountService.deactivateAccount(accountId);
      
      res.json({ message: 'Account deactivated successfully' });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to deactivate account' 
      });
    }
  };

  /**
   * Validate account structure
   */
  validateAccountStructure = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const accountService = new AccountService(this.em.fork());
      const validation = await accountService.validateAccountStructure(req.organization.id);
      
      res.json(validation);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to validate account structure' 
      });
    }
  };

  /**
   * Get account by ID
   */
  getAccount = async (req: Request, res: Response): Promise<void> => {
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

      const accountService = new AccountService(this.em.fork());
      const account = await this.em.findOne(ChartOfAccount, { 
        id: accountId, 
        organization: { id: req.organization.id } 
      });
      
      if (!account) {
        res.status(404).json({ error: 'Account not found' });
        return;
      }
      
      res.json(account);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch account' 
      });
    }
  };
}
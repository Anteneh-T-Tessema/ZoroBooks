import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { BankService, BankConnectionData, SyncOptions } from '../services/BankService';
const { body, param, query, validationResult } = require('express-validator');

export class BankController {
  constructor(private em: EntityManager) {}

  /**
   * Validation rules for connecting bank account
   */
  static connectBankValidation = [
    body('publicToken').isLength({ min: 1 }).withMessage('Public token is required'),
    body('institutionId').isLength({ min: 1 }).withMessage('Institution ID is required'),
    body('accountIds').isArray({ min: 1 }).withMessage('At least one account ID is required')
  ];

  /**
   * Validation rules for syncing transactions
   */
  static syncTransactionsValidation = [
    param('connectionId').isUUID().withMessage('Valid connection ID is required'),
    body('startDate').optional().isISO8601().withMessage('Start date must be valid ISO date'),
    body('endDate').optional().isISO8601().withMessage('End date must be valid ISO date')
  ];

  /**
   * Connect bank account using Plaid
   */
  connectBank = async (req: Request, res: Response): Promise<void> => {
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

      const connectionData: BankConnectionData = {
        ...req.body,
        organizationId: req.organization.id
      };

      const bankService = new BankService(this.em.fork());
      const connection = await bankService.connectBankAccount(connectionData);
      
      res.status(201).json({
        message: 'Bank account connected successfully',
        connection
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to connect bank account' 
      });
    }
  };

  /**
   * Get bank connections for organization
   */
  getBankConnections = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const bankService = new BankService(this.em.fork());
      const connections = await bankService.getBankConnections(req.organization.id);
      
      res.json(connections);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch bank connections' 
      });
    }
  };

  /**
   * Get bank connection by ID
   */
  getBankConnection = async (req: Request, res: Response): Promise<void> => {
    try {
      const { connectionId } = req.params;

      if (!connectionId) {
        res.status(400).json({ error: 'Connection ID is required' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const bankService = new BankService(this.em.fork());
      const connection = await bankService.getBankConnectionById(connectionId);
      
      if (!connection || connection.organization.id !== req.organization.id) {
        res.status(404).json({ error: 'Bank connection not found' });
        return;
      }
      
      res.json(connection);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch bank connection' 
      });
    }
  };

  /**
   * Sync transactions for a bank connection
   */
  syncTransactions = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      const { connectionId } = req.params;

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const syncOptions: SyncOptions = {
        startDate: req.body.startDate ? new Date(req.body.startDate) : undefined,
        endDate: req.body.endDate ? new Date(req.body.endDate) : undefined,
        forceSync: req.body.forceSync || false
      };

      const bankService = new BankService(this.em.fork());
      const result = await bankService.syncTransactions(connectionId, syncOptions);
      
      res.json({
        message: 'Transaction sync completed',
        result
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to sync transactions' 
      });
    }
  };

  /**
   * Get bank transactions with pagination and filtering
   */
  getBankTransactions = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const connectionId = req.query.connectionId as string;
      const startDate = req.query.startDate as string;
      const endDate = req.query.endDate as string;
      const status = req.query.status as string;
      const page = parseInt(req.query.page as string) || 1;
      const limit = parseInt(req.query.limit as string) || 50;

      const bankService = new BankService(this.em.fork());
      const transactions = await bankService.getBankTransactions(
        req.organization.id,
        { connectionId, startDate, endDate, status, page, limit }
      );
      
      res.json(transactions);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch bank transactions' 
      });
    }
  };

  /**
   * Get bank transaction by ID
   */
  getBankTransaction = async (req: Request, res: Response): Promise<void> => {
    try {
      const { transactionId } = req.params;

      if (!transactionId) {
        res.status(400).json({ error: 'Transaction ID is required' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const bankService = new BankService(this.em.fork());
      const transaction = await bankService.getBankTransactionById(transactionId);
      
      if (!transaction || transaction.bankConnection.organization.id !== req.organization.id) {
        res.status(404).json({ error: 'Bank transaction not found' });
        return;
      }
      
      res.json(transaction);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to fetch bank transaction' 
      });
    }
  };

  /**
   * Update bank connection status
   */
  updateConnectionStatus = async (req: Request, res: Response): Promise<void> => {
    try {
      const { connectionId } = req.params;
      const { status } = req.body;

      if (!connectionId) {
        res.status(400).json({ error: 'Connection ID is required' });
        return;
      }

      if (!status || !['active', 'inactive', 'error'].includes(status)) {
        res.status(400).json({ error: 'Valid status is required (active, inactive, error)' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const bankService = new BankService(this.em.fork());
      const connection = await bankService.updateConnectionStatus(connectionId, status);
      
      res.json({
        message: 'Connection status updated successfully',
        connection
      });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to update connection status' 
      });
    }
  };

  /**
   * Delete bank connection
   */
  deleteBankConnection = async (req: Request, res: Response): Promise<void> => {
    try {
      const { connectionId } = req.params;

      if (!connectionId) {
        res.status(400).json({ error: 'Connection ID is required' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const bankService = new BankService(this.em.fork());
      await bankService.deleteBankConnection(connectionId);
      
      res.json({ message: 'Bank connection deleted successfully' });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Failed to delete bank connection' 
      });
    }
  };

  /**
   * Get connection health status
   */
  getConnectionHealth = async (req: Request, res: Response): Promise<void> => {
    try {
      const { connectionId } = req.params;

      if (!connectionId) {
        res.status(400).json({ error: 'Connection ID is required' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      const bankService = new BankService(this.em.fork());
      const health = await bankService.checkConnectionHealth(connectionId);
      
      res.json(health);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to check connection health' 
      });
    }
  };
}
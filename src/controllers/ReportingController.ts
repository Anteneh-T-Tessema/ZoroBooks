import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { ReportingService, DateRange } from '../services/ReportingService';
const { query, validationResult } = require('express-validator');

export class ReportingController {
  constructor(private em: EntityManager) {}

  /**
   * Validation rules for date range queries
   */
  static dateRangeValidation = [
    query('startDate').isISO8601().withMessage('Valid start date is required'),
    query('endDate').isISO8601().withMessage('Valid end date is required')
  ];

  /**
   * Generate Income Statement
   */
  getIncomeStatement = async (req: Request, res: Response): Promise<void> => {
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

      const dateRange: DateRange = {
        startDate: new Date(req.query.startDate as string),
        endDate: new Date(req.query.endDate as string)
      };

      const comparisonStartDate = req.query.comparisonStartDate as string;
      const comparisonEndDate = req.query.comparisonEndDate as string;

      let comparisonDateRange: DateRange | undefined;
      if (comparisonStartDate && comparisonEndDate) {
        comparisonDateRange = {
          startDate: new Date(comparisonStartDate),
          endDate: new Date(comparisonEndDate)
        };
      }

      const reportingService = new ReportingService(this.em.fork());
      const incomeStatement = await reportingService.generateIncomeStatement(
        req.organization.id,
        dateRange,
        comparisonDateRange
      );
      
      res.json(incomeStatement);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to generate income statement' 
      });
    }
  };

  /**
   * Generate Balance Sheet
   */
  getBalanceSheet = async (req: Request, res: Response): Promise<void> => {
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

      const comparisonDate = req.query.comparisonDate as string;

      const reportingService = new ReportingService(this.em.fork());
      const balanceSheet = await reportingService.generateBalanceSheet(
        req.organization.id,
        new Date(asOfDate),
        comparisonDate ? new Date(comparisonDate) : undefined
      );
      
      res.json(balanceSheet);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to generate balance sheet' 
      });
    }
  };

  /**
   * Generate Cash Flow Statement
   */
  getCashFlowStatement = async (req: Request, res: Response): Promise<void> => {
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

      const dateRange: DateRange = {
        startDate: new Date(req.query.startDate as string),
        endDate: new Date(req.query.endDate as string)
      };

      const comparisonStartDate = req.query.comparisonStartDate as string;
      const comparisonEndDate = req.query.comparisonEndDate as string;

      let comparisonDateRange: DateRange | undefined;
      if (comparisonStartDate && comparisonEndDate) {
        comparisonDateRange = {
          startDate: new Date(comparisonStartDate),
          endDate: new Date(comparisonEndDate)
        };
      }

      const reportingService = new ReportingService(this.em.fork());
      const cashFlowStatement = await reportingService.generateCashFlowStatement(
        req.organization.id,
        dateRange,
        comparisonDateRange
      );
      
      res.json(cashFlowStatement);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to generate cash flow statement' 
      });
    }
  };

  /**
   * Generate Trial Balance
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

      const reportingService = new ReportingService(this.em.fork());
      const trialBalance = await reportingService.generateTrialBalance(
        req.organization.id,
        new Date(asOfDate)
      );
      
      res.json(trialBalance);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to generate trial balance' 
      });
    }
  };

  /**
   * Get transaction drill-down for a specific account and period
   */
  getTransactionDrillDown = async (req: Request, res: Response): Promise<void> => {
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

      if (!startDate || !endDate) {
        res.status(400).json({ error: 'Start date and end date are required' });
        return;
      }

      const dateRange: DateRange = {
        startDate: new Date(startDate),
        endDate: new Date(endDate)
      };

      const reportingService = new ReportingService(this.em.fork());
      const drillDown = await reportingService.getTransactionDrillDown(
        accountId,
        dateRange
      );
      
      res.json(drillDown);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get transaction drill-down' 
      });
    }
  };

  /**
   * Get account balances for a specific date
   */
  getAccountBalances = async (req: Request, res: Response): Promise<void> => {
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

      const accountType = req.query.accountType as string;

      const reportingService = new ReportingService(this.em.fork());
      const balances = await reportingService.getAccountBalances(
        req.organization.id,
        new Date(asOfDate),
        accountType
      );
      
      res.json(balances);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get account balances' 
      });
    }
  };

  /**
   * Get financial summary dashboard data
   */
  getFinancialSummary = async (req: Request, res: Response): Promise<void> => {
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

      const reportingService = new ReportingService(this.em.fork());
      
      // Get current period data
      const currentDate = new Date(asOfDate);
      const startOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
      const endOfMonth = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 0);

      const [balanceSheet, incomeStatement, trialBalance] = await Promise.all([
        reportingService.generateBalanceSheet(req.organization.id, currentDate),
        reportingService.generateIncomeStatement(req.organization.id, {
          startDate: startOfMonth,
          endDate: endOfMonth
        }),
        reportingService.generateTrialBalance(req.organization.id, currentDate)
      ]);

      const summary = {
        asOfDate: currentDate,
        totalAssets: balanceSheet.totalAssets,
        totalLiabilities: balanceSheet.totalLiabilities,
        totalEquity: balanceSheet.totalEquity,
        totalRevenue: incomeStatement.totalRevenue,
        totalExpenses: incomeStatement.totalExpenses,
        netIncome: incomeStatement.netIncome,
        trialBalanceTotal: trialBalance.totalDebits,
        isBalanced: trialBalance.isBalanced
      };
      
      res.json(summary);
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to get financial summary' 
      });
    }
  };

  /**
   * Export financial report to CSV/PDF
   */
  exportReport = async (req: Request, res: Response): Promise<void> => {
    try {
      const { reportType } = req.params;
      const format = req.query.format as string || 'json';

      if (!['income-statement', 'balance-sheet', 'cash-flow', 'trial-balance'].includes(reportType)) {
        res.status(400).json({ error: 'Invalid report type' });
        return;
      }

      if (!['json', 'csv'].includes(format)) {
        res.status(400).json({ error: 'Invalid format. Supported formats: json, csv' });
        return;
      }

      if (!req.organization) {
        res.status(401).json({ error: 'Organization context required' });
        return;
      }

      // For now, we'll just return JSON format
      // In a real implementation, you would add CSV/PDF export functionality
      res.json({
        message: 'Export functionality not yet implemented',
        reportType,
        format,
        organizationId: req.organization.id
      });
    } catch (error) {
      res.status(500).json({ 
        error: error instanceof Error ? error.message : 'Failed to export report' 
      });
    }
  };
}
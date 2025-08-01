import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { MultiCurrencyService, CurrencyConversionRequest } from '../services/MultiCurrencyService';

export class MultiCurrencyController {
  private currencyService: MultiCurrencyService;

  constructor(private em: EntityManager) {
    this.currencyService = new MultiCurrencyService(em);
  }

  async convertCurrency(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const conversionRequest: CurrencyConversionRequest = req.body;

      // Validate required fields
      if (!conversionRequest.fromCurrency) {
        res.status(400).json({
          success: false,
          error: 'From currency is required'
        });
        return;
      }

      if (!conversionRequest.toCurrency) {
        res.status(400).json({
          success: false,
          error: 'To currency is required'
        });
        return;
      }

      if (!conversionRequest.amount || conversionRequest.amount <= 0) {
        res.status(400).json({
          success: false,
          error: 'Amount must be positive'
        });
        return;
      }

      // Convert date string to Date object if provided
      if (conversionRequest.conversionDate && typeof conversionRequest.conversionDate === 'string') {
        conversionRequest.conversionDate = new Date(conversionRequest.conversionDate);
      }

      const result = await this.currencyService.convertCurrency(
        conversionRequest,
        userId,
        organizationId
      );

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error converting currency:', error);
      
      if (error.message.includes('Invalid currency') || error.message.includes('not active')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('not available')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to convert currency'
        });
      }
    }
  }

  async updateExchangeRates(req: Request, res: Response): Promise<void> {
    try {
      const { provider, currencies } = req.body;
      const { userId } = req.user as any;

      // Validate currencies array if provided
      if (currencies && !Array.isArray(currencies)) {
        res.status(400).json({
          success: false,
          error: 'Currencies must be an array'
        });
        return;
      }

      // Check if user has permission to update rates (admin only)
      if (!this.isAdmin(userId)) {
        res.status(403).json({
          success: false,
          error: 'Insufficient permissions to update exchange rates'
        });
        return;
      }

      const result = await this.currencyService.updateExchangeRates(provider, currencies);

      res.json({
        success: true,
        data: result
      });

    } catch (error) {
      console.error('Error updating exchange rates:', error);
      res.status(500).json({
        success: false,
        error: error.message || 'Failed to update exchange rates'
      });
    }
  }

  async getCurrencyGainLossReport(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { startDate, endDate, baseCurrency } = req.query;

      // Validate date parameters
      if (!startDate || !endDate) {
        res.status(400).json({
          success: false,
          error: 'Start date and end date are required'
        });
        return;
      }

      const parsedStartDate = new Date(startDate as string);
      const parsedEndDate = new Date(endDate as string);

      if (isNaN(parsedStartDate.getTime()) || isNaN(parsedEndDate.getTime())) {
        res.status(400).json({
          success: false,
          error: 'Invalid date format'
        });
        return;
      }

      if (parsedStartDate >= parsedEndDate) {
        res.status(400).json({
          success: false,
          error: 'Start date must be before end date'
        });
        return;
      }

      const report = await this.currencyService.getCurrencyGainLossReport(
        organizationId,
        parsedStartDate,
        parsedEndDate,
        baseCurrency as string
      );

      res.json({
        success: true,
        data: report
      });

    } catch (error) {
      console.error('Error generating currency gain/loss report:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to generate currency gain/loss report'
      });
    }
  }

  async getSupportedCurrencies(req: Request, res: Response): Promise<void> {
    try {
      const currencies = await this.currencyService.getSupportedCurrencies();

      res.json({
        success: true,
        data: currencies
      });

    } catch (error) {
      console.error('Error getting supported currencies:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get supported currencies'
      });
    }
  }

  async getCurrentExchangeRates(req: Request, res: Response): Promise<void> {
    try {
      const { baseCurrency } = req.query;

      const rates = await this.currencyService.getCurrentExchangeRates(baseCurrency as string);

      res.json({
        success: true,
        data: {
          baseCurrency: baseCurrency || 'USD',
          rates,
          lastUpdated: new Date(),
          rateCount: rates.length
        }
      });

    } catch (error) {
      console.error('Error getting current exchange rates:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get current exchange rates'
      });
    }
  }

  async convertExpenseAmount(req: Request, res: Response): Promise<void> {
    try {
      const { expenseId } = req.params;
      const { organizationId, userId } = req.user as any;
      const { toCurrency, useHistoricalRate, overrideRate, notes } = req.body;

      if (!toCurrency) {
        res.status(400).json({
          success: false,
          error: 'Target currency is required'
        });
        return;
      }

      // Get the expense to convert
      const expense = await this.em.findOne('Expense', {
        id: expenseId,
        organizationId
      });

      if (!expense) {
        res.status(404).json({
          success: false,
          error: 'Expense not found'
        });
        return;
      }

      // Create conversion request
      const conversionRequest: CurrencyConversionRequest = {
        expenseId: expense.id,
        fromCurrency: expense.currency,
        toCurrency,
        amount: expense.totalAmount,
        conversionDate: expense.expenseDate,
        useHistoricalRate: useHistoricalRate || false,
        overrideRate,
        notes
      };

      const result = await this.currencyService.convertCurrency(
        conversionRequest,
        userId,
        organizationId
      );

      res.json({
        success: true,
        data: {
          expenseId,
          conversion: result,
          originalExpense: {
            amount: expense.totalAmount,
            currency: expense.currency,
            date: expense.expenseDate
          }
        }
      });

    } catch (error) {
      console.error('Error converting expense amount:', error);
      
      if (error.message.includes('not found')) {
        res.status(404).json({
          success: false,
          error: error.message
        });
      } else if (error.message.includes('Invalid currency') || error.message.includes('not available')) {
        res.status(400).json({
          success: false,
          error: error.message
        });
      } else {
        res.status(500).json({
          success: false,
          error: 'Failed to convert expense amount'
        });
      }
    }
  }

  async batchConvertExpenses(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, userId } = req.user as any;
      const { expenseIds, toCurrency, useHistoricalRate, overrideRate } = req.body;

      // Validate input
      if (!expenseIds || !Array.isArray(expenseIds) || expenseIds.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Expense IDs array is required'
        });
        return;
      }

      if (!toCurrency) {
        res.status(400).json({
          success: false,
          error: 'Target currency is required'
        });
        return;
      }

      if (expenseIds.length > 100) {
        res.status(400).json({
          success: false,
          error: 'Batch conversion is limited to 100 expenses at a time'
        });
        return;
      }

      // Get all expenses
      const expenses = await this.em.find('Expense', {
        id: { $in: expenseIds },
        organizationId
      });

      if (expenses.length !== expenseIds.length) {
        res.status(400).json({
          success: false,
          error: 'One or more expenses not found or do not belong to organization'
        });
        return;
      }

      // Convert each expense
      const results = [];
      const errors = [];

      for (const expense of expenses) {
        try {
          const conversionRequest: CurrencyConversionRequest = {
            expenseId: expense.id,
            fromCurrency: expense.currency,
            toCurrency,
            amount: expense.totalAmount,
            conversionDate: expense.expenseDate,
            useHistoricalRate: useHistoricalRate || false,
            overrideRate,
            notes: 'Batch conversion'
          };

          const result = await this.currencyService.convertCurrency(
            conversionRequest,
            userId,
            organizationId
          );

          results.push({
            expenseId: expense.id,
            success: true,
            conversion: result
          });

        } catch (error) {
          errors.push({
            expenseId: expense.id,
            success: false,
            error: error.message
          });
        }
      }

      res.json({
        success: true,
        data: {
          results,
          errors,
          summary: {
            total: expenseIds.length,
            successful: results.length,
            failed: errors.length,
            targetCurrency: toCurrency
          }
        }
      });

    } catch (error) {
      console.error('Error in batch currency conversion:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to perform batch currency conversion'
      });
    }
  }

  async getCurrencyAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { timeframe = 'month', baseCurrency } = req.query;

      // Validate timeframe
      const validTimeframes = ['week', 'month', 'quarter', 'year'];
      if (!validTimeframes.includes(timeframe as string)) {
        res.status(400).json({
          success: false,
          error: `Invalid timeframe. Must be one of: ${validTimeframes.join(', ')}`
        });
        return;
      }

      // Calculate date range
      const now = new Date();
      const startDate = new Date();
      
      switch (timeframe) {
        case 'week':
          startDate.setDate(now.getDate() - 7);
          break;
        case 'month':
          startDate.setMonth(now.getMonth() - 1);
          break;
        case 'quarter':
          startDate.setMonth(now.getMonth() - 3);
          break;
        case 'year':
          startDate.setFullYear(now.getFullYear() - 1);
          break;
      }

      // Get currency gain/loss report for analytics
      const gainLossReport = await this.currencyService.getCurrencyGainLossReport(
        organizationId,
        startDate,
        now,
        baseCurrency as string
      );

      // Get current exchange rates
      const currentRates = await this.currencyService.getCurrentExchangeRates(baseCurrency as string);

      // Calculate additional analytics
      const analytics = {
        period: {
          timeframe,
          startDate,
          endDate: now
        },
        gainLoss: gainLossReport,
        currentRates: {
          baseCurrency: baseCurrency || 'USD',
          rates: currentRates,
          lastUpdated: new Date()
        },
        insights: {
          mostVolatileCurrency: gainLossReport.byCurrency
            .sort((a, b) => b.rateVariance - a.rateVariance)[0]?.currency || 'N/A',
          largestGainLossCurrency: gainLossReport.byCurrency
            .sort((a, b) => Math.abs(b.gainLoss) - Math.abs(a.gainLoss))[0]?.currency || 'N/A',
          totalCurrencyExposure: gainLossReport.summary.currenciesInvolved.length,
          riskLevel: Math.abs(gainLossReport.summary.totalGainLoss) > 10000 ? 'HIGH' : 
                    Math.abs(gainLossReport.summary.totalGainLoss) > 5000 ? 'MEDIUM' : 'LOW'
        }
      };

      res.json({
        success: true,
        data: analytics
      });

    } catch (error) {
      console.error('Error getting currency analytics:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get currency analytics'
      });
    }
  }

  async getConversionHistory(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user as any;
      const { expenseId, startDate, endDate, currency, limit = 50, offset = 0 } = req.query;

      // Mock implementation - in production, this would query the database
      const conversions = [
        {
          id: 'conv-001',
          expenseId: expenseId || 'expense-1',
          originalAmount: 100.00,
          originalCurrency: 'EUR',
          convertedAmount: 118.00,
          convertedCurrency: 'USD',
          exchangeRate: 1.18,
          conversionDate: new Date('2024-01-20'),
          conversionMethod: 'REAL_TIME',
          gainLoss: 0,
          performedBy: 'user-123',
          createdAt: new Date('2024-01-20T10:30:00Z')
        },
        {
          id: 'conv-002',
          expenseId: expenseId || 'expense-2',
          originalAmount: 50.00,
          originalCurrency: 'GBP',
          convertedAmount: 68.50,
          convertedCurrency: 'USD',
          exchangeRate: 1.37,
          conversionDate: new Date('2024-01-19'),
          conversionMethod: 'HISTORICAL',
          gainLoss: -1.50,
          performedBy: 'user-456',
          createdAt: new Date('2024-01-19T14:15:00Z')
        }
      ];

      // Apply filters
      let filteredConversions = conversions;
      
      if (expenseId) {
        filteredConversions = filteredConversions.filter(c => c.expenseId === expenseId);
      }
      
      if (currency) {
        filteredConversions = filteredConversions.filter(c => 
          c.originalCurrency === currency || c.convertedCurrency === currency
        );
      }
      
      if (startDate) {
        const start = new Date(startDate as string);
        filteredConversions = filteredConversions.filter(c => c.conversionDate >= start);
      }
      
      if (endDate) {
        const end = new Date(endDate as string);
        filteredConversions = filteredConversions.filter(c => c.conversionDate <= end);
      }

      // Apply pagination
      const startIndex = parseInt(offset as string);
      const pageSize = Math.min(parseInt(limit as string), 100);
      const paginatedConversions = filteredConversions.slice(startIndex, startIndex + pageSize);

      res.json({
        success: true,
        data: {
          conversions: paginatedConversions,
          total: filteredConversions.length,
          page: Math.floor(startIndex / pageSize) + 1,
          pageSize,
          hasMore: startIndex + pageSize < filteredConversions.length
        }
      });

    } catch (error) {
      console.error('Error getting conversion history:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to get conversion history'
      });
    }
  }

  private isAdmin(userId: string): boolean {
    // Simplified admin check - in production, would check actual user roles
    return userId.includes('admin') || userId.includes('finance');
  }
}
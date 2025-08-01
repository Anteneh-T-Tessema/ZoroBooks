import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { InvoiceAnalyticsService, AnalyticsFilters } from '../services/InvoiceAnalyticsService';

export class InvoiceAnalyticsController {
  private analyticsService: InvoiceAnalyticsService;

  constructor(em: EntityManager) {
    this.analyticsService = new InvoiceAnalyticsService(em);
  }

  async getDashboardSummary(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, customerId, currency } = req.query;

      const filters: AnalyticsFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        customerId: customerId as string,
        currency: currency as string
      };

      const [
        statusSummary,
        salesMetrics,
        customerBehavior,
        cashFlowForecast
      ] = await Promise.all([
        this.analyticsService.getInvoiceStatusSummary(filters),
        this.analyticsService.getSalesPerformanceMetrics(filters),
        this.analyticsService.getCustomerPaymentBehavior(filters),
        this.analyticsService.getCashFlowForecast(filters, 30) // 30-day forecast for dashboard
      ]);

      res.json({
        success: true,
        data: {
          statusSummary,
          salesMetrics,
          topCustomers: customerBehavior.slice(0, 10), // Top 10 customers
          cashFlowForecast: cashFlowForecast.slice(0, 30), // Next 30 days
          generatedAt: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('Error getting dashboard summary:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'DASHBOARD_ERROR',
          message: 'Failed to generate dashboard summary',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getInvoiceStatusSummary(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, customerId, currency } = req.query;

      const filters: AnalyticsFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        customerId: customerId as string,
        currency: currency as string
      };

      const statusSummary = await this.analyticsService.getInvoiceStatusSummary(filters);

      res.json({
        success: true,
        data: statusSummary
      });
    } catch (error) {
      console.error('Error getting invoice status summary:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'STATUS_SUMMARY_ERROR',
          message: 'Failed to get invoice status summary',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getSalesPerformanceMetrics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, customerId, currency } = req.query;

      const filters: AnalyticsFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        customerId: customerId as string,
        currency: currency as string
      };

      const salesMetrics = await this.analyticsService.getSalesPerformanceMetrics(filters);

      res.json({
        success: true,
        data: salesMetrics
      });
    } catch (error) {
      console.error('Error getting sales performance metrics:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SALES_METRICS_ERROR',
          message: 'Failed to get sales performance metrics',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getCustomerPaymentBehavior(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, customerId, currency, limit = '50' } = req.query;

      const filters: AnalyticsFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        customerId: customerId as string,
        currency: currency as string
      };

      const customerBehavior = await this.analyticsService.getCustomerPaymentBehavior(filters);
      const limitedResults = customerBehavior.slice(0, parseInt(limit as string));

      res.json({
        success: true,
        data: {
          customers: limitedResults,
          total: customerBehavior.length,
          limit: parseInt(limit as string)
        }
      });
    } catch (error) {
      console.error('Error getting customer payment behavior:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'CUSTOMER_BEHAVIOR_ERROR',
          message: 'Failed to get customer payment behavior',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getCashFlowForecast(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, customerId, currency, days = '90' } = req.query;

      const filters: AnalyticsFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        customerId: customerId as string,
        currency: currency as string
      };

      const forecastDays = Math.min(365, Math.max(1, parseInt(days as string))); // Limit to 1-365 days
      const cashFlowForecast = await this.analyticsService.getCashFlowForecast(filters, forecastDays);

      res.json({
        success: true,
        data: {
          forecast: cashFlowForecast,
          period: {
            days: forecastDays,
            startDate: filters.startDate || new Date(),
            endDate: new Date((filters.startDate || new Date()).getTime() + (forecastDays * 24 * 60 * 60 * 1000))
          }
        }
      });
    } catch (error) {
      console.error('Error getting cash flow forecast:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'CASH_FLOW_ERROR',
          message: 'Failed to get cash flow forecast',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getRealtimeMetrics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { currency } = req.query;

      // Get today's metrics
      const today = new Date();
      const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());
      const endOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59);

      const filters: AnalyticsFilters = {
        organizationId,
        startDate: startOfDay,
        endDate: endOfDay,
        currency: currency as string
      };

      const [todayMetrics, statusSummary] = await Promise.all([
        this.analyticsService.getSalesPerformanceMetrics(filters),
        this.analyticsService.getInvoiceStatusSummary(filters)
      ]);

      // Get this month's metrics for comparison
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const monthFilters: AnalyticsFilters = {
        organizationId,
        startDate: startOfMonth,
        endDate: today,
        currency: currency as string
      };

      const monthMetrics = await this.analyticsService.getSalesPerformanceMetrics(monthFilters);

      res.json({
        success: true,
        data: {
          today: {
            revenue: todayMetrics.totalRevenue,
            invoices: todayMetrics.invoiceCount,
            payments: todayMetrics.paidInvoices,
            averageValue: todayMetrics.averageInvoiceValue
          },
          month: {
            revenue: monthMetrics.totalRevenue,
            invoices: monthMetrics.invoiceCount,
            payments: monthMetrics.paidInvoices,
            growth: monthMetrics.monthlyGrowth
          },
          status: statusSummary,
          lastUpdated: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('Error getting realtime metrics:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'REALTIME_METRICS_ERROR',
          message: 'Failed to get realtime metrics',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getTopCustomersByRevenue(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, currency, limit = '10' } = req.query;

      const filters: AnalyticsFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        currency: currency as string
      };

      const customerBehavior = await this.analyticsService.getCustomerPaymentBehavior(filters);
      const topCustomers = customerBehavior
        .sort((a, b) => b.totalRevenue - a.totalRevenue)
        .slice(0, parseInt(limit as string));

      res.json({
        success: true,
        data: {
          customers: topCustomers,
          total: customerBehavior.length,
          limit: parseInt(limit as string)
        }
      });
    } catch (error) {
      console.error('Error getting top customers by revenue:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'TOP_CUSTOMERS_ERROR',
          message: 'Failed to get top customers by revenue',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getHighRiskCustomers(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, currency, limit = '20' } = req.query;

      const filters: AnalyticsFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        currency: currency as string
      };

      const customerBehavior = await this.analyticsService.getCustomerPaymentBehavior(filters);
      const highRiskCustomers = customerBehavior
        .filter(customer => customer.riskScore === 'HIGH' || customer.overdueAmount > 0)
        .sort((a, b) => b.overdueAmount - a.overdueAmount)
        .slice(0, parseInt(limit as string));

      res.json({
        success: true,
        data: {
          customers: highRiskCustomers,
          total: customerBehavior.filter(c => c.riskScore === 'HIGH' || c.overdueAmount > 0).length,
          limit: parseInt(limit as string)
        }
      });
    } catch (error) {
      console.error('Error getting high risk customers:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'HIGH_RISK_CUSTOMERS_ERROR',
          message: 'Failed to get high risk customers',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }
}
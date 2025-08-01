import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { FinancialReportsService, CustomReportFilters, ExportOptions } from '../services/FinancialReportsService';

export class FinancialReportsController {
  private reportsService: FinancialReportsService;

  constructor(em: EntityManager) {
    this.reportsService = new FinancialReportsService(em);
  }

  async getAgedReceivablesReport(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, customerId, currency } = req.query;

      const filters: CustomReportFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        customerId: customerId as string,
        currency: currency as string
      };

      const report = await this.reportsService.generateAgedReceivablesReport(filters);

      // Calculate summary totals
      const summary = report.reduce((acc, customer) => ({
        totalCustomers: acc.totalCustomers + 1,
        totalOutstanding: acc.totalOutstanding + customer.totalOutstanding,
        current: acc.current + customer.current,
        days31to60: acc.days31to60 + customer.days31to60,
        days61to90: acc.days61to90 + customer.days61to90,
        over90Days: acc.over90Days + customer.over90Days
      }), {
        totalCustomers: 0,
        totalOutstanding: 0,
        current: 0,
        days31to60: 0,
        days61to90: 0,
        over90Days: 0
      });

      res.json({
        success: true,
        data: {
          summary,
          customers: report,
          generatedAt: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('Error generating aged receivables report:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'AGED_RECEIVABLES_ERROR',
          message: 'Failed to generate aged receivables report',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getSalesAnalysisReport(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, customerId, currency, status } = req.query;

      const filters: CustomReportFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        customerId: customerId as string,
        currency: currency as string,
        status: status ? (status as string).split(',') : undefined
      };

      const report = await this.reportsService.generateSalesAnalysisReport(filters);

      res.json({
        success: true,
        data: report
      });
    } catch (error) {
      console.error('Error generating sales analysis report:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SALES_ANALYSIS_ERROR',
          message: 'Failed to generate sales analysis report',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getCollectionEfficiencyReport(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { startDate, endDate, currency } = req.query;

      const filters: CustomReportFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        currency: currency as string
      };

      const report = await this.reportsService.generateCollectionEfficiencyMetrics(filters);

      res.json({
        success: true,
        data: report
      });
    } catch (error) {
      console.error('Error generating collection efficiency report:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'COLLECTION_EFFICIENCY_ERROR',
          message: 'Failed to generate collection efficiency report',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async generateCustomReport(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { 
        startDate, 
        endDate, 
        customerId, 
        currency, 
        status, 
        groupBy, 
        sortBy, 
        sortOrder, 
        limit 
      } = req.query;

      const filters: CustomReportFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate as string) : undefined,
        endDate: endDate ? new Date(endDate as string) : undefined,
        customerId: customerId as string,
        currency: currency as string,
        status: status ? (status as string).split(',') : undefined,
        groupBy: groupBy as 'customer' | 'product' | 'month' | 'quarter' | 'year',
        sortBy: sortBy as string,
        sortOrder: (sortOrder as 'ASC' | 'DESC') || 'DESC',
        limit: limit ? parseInt(limit as string) : undefined
      };

      const report = await this.reportsService.generateCustomReport(filters);

      res.json({
        success: true,
        data: {
          filters: {
            ...filters,
            startDate: filters.startDate?.toISOString(),
            endDate: filters.endDate?.toISOString()
          },
          results: report,
          generatedAt: new Date().toISOString()
        }
      });
    } catch (error) {
      console.error('Error generating custom report:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'CUSTOM_REPORT_ERROR',
          message: 'Failed to generate custom report',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async exportReport(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;
      const { reportType, format = 'CSV', includeCharts = false } = req.body;
      const { 
        startDate, 
        endDate, 
        customerId, 
        currency, 
        status, 
        groupBy, 
        sortBy, 
        sortOrder, 
        limit 
      } = req.body.filters || {};

      const filters: CustomReportFilters = {
        organizationId,
        startDate: startDate ? new Date(startDate) : undefined,
        endDate: endDate ? new Date(endDate) : undefined,
        customerId,
        currency,
        status: status ? status.split(',') : undefined,
        groupBy,
        sortBy,
        sortOrder: sortOrder || 'DESC',
        limit: limit ? parseInt(limit) : undefined
      };

      let reportData: any;

      switch (reportType) {
        case 'aged-receivables':
          reportData = await this.reportsService.generateAgedReceivablesReport(filters);
          break;
        case 'sales-analysis':
          reportData = await this.reportsService.generateSalesAnalysisReport(filters);
          break;
        case 'collection-efficiency':
          reportData = await this.reportsService.generateCollectionEfficiencyMetrics(filters);
          break;
        case 'custom':
          reportData = await this.reportsService.generateCustomReport(filters);
          break;
        default:
          throw new Error(`Unsupported report type: ${reportType}`);
      }

      const exportOptions: ExportOptions = {
        format: format.toUpperCase() as 'PDF' | 'EXCEL' | 'CSV',
        includeCharts: includeCharts === 'true' || includeCharts === true
      };

      const exportBuffer = await this.reportsService.exportReport(reportData, exportOptions);

      // Set appropriate headers for file download
      const timestamp = new Date().toISOString().split('T')[0];
      const filename = `${reportType}-report-${timestamp}.${format.toLowerCase()}`;
      
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Type', this.getContentType(format));
      res.setHeader('Content-Length', exportBuffer.length);

      res.send(exportBuffer);
    } catch (error) {
      console.error('Error exporting report:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'EXPORT_ERROR',
          message: 'Failed to export report',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getReportTemplates(req: Request, res: Response): Promise<void> {
    try {
      const templates = [
        {
          id: 'aged-receivables-standard',
          name: 'Standard Aged Receivables',
          description: 'Standard aging report with 30/60/90 day buckets',
          type: 'aged-receivables',
          fields: ['customerName', 'current', 'days31to60', 'days61to90', 'over90Days', 'totalOutstanding']
        },
        {
          id: 'sales-summary',
          name: 'Sales Summary Report',
          description: 'High-level sales performance overview',
          type: 'sales-analysis',
          fields: ['period', 'totalSales', 'totalInvoices', 'averageInvoiceValue', 'paymentRate']
        },
        {
          id: 'collection-performance',
          name: 'Collection Performance',
          description: 'Detailed collection efficiency metrics',
          type: 'collection-efficiency',
          fields: ['dso', 'averageCollectionTime', 'collectionRate', 'agingTrends']
        },
        {
          id: 'customer-analysis',
          name: 'Customer Analysis',
          description: 'Customer-focused sales and payment analysis',
          type: 'custom',
          fields: ['customerName', 'totalSales', 'invoiceCount', 'paymentRate', 'averagePaymentTime']
        }
      ];

      res.json({
        success: true,
        data: templates
      });
    } catch (error) {
      console.error('Error getting report templates:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'TEMPLATES_ERROR',
          message: 'Failed to get report templates',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  async getReportSchedules(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.user!;

      // Placeholder for scheduled reports functionality
      // In a real implementation, this would fetch from a schedules table
      const schedules = [
        {
          id: 'schedule-1',
          name: 'Monthly Aged Receivables',
          reportType: 'aged-receivables',
          frequency: 'monthly',
          recipients: ['finance@company.com'],
          nextRun: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // Next week
          active: true
        }
      ];

      res.json({
        success: true,
        data: schedules
      });
    } catch (error) {
      console.error('Error getting report schedules:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SCHEDULES_ERROR',
          message: 'Failed to get report schedules',
          details: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  private getContentType(format: string): string {
    switch (format.toUpperCase()) {
      case 'PDF':
        return 'application/pdf';
      case 'EXCEL':
        return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      case 'CSV':
        return 'text/csv';
      default:
        return 'application/octet-stream';
    }
  }
}
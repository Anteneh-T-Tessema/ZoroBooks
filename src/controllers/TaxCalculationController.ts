import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { TaxCalculationService, TaxCalculationRequest, Address } from '../services/TaxCalculationService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class TaxCalculationController {
  private taxCalculationService: TaxCalculationService;

  constructor(private em: EntityManager) {
    this.taxCalculationService = new TaxCalculationService(em);
  }

  /**
   * Calculate taxes for a transaction
   * POST /api/tax/calculate
   */
  async calculateTax(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const taxRequest: TaxCalculationRequest = req.body;

      const result = await this.taxCalculationService.calculateTax(taxRequest);

      res.json({
        success: true,
        data: {
          subtotal: result.subtotal,
          totalTaxAmount: result.totalTaxAmount,
          totalAmount: result.totalAmount,
          currency: result.currency,
          taxBreakdown: result.taxBreakdown.map(item => ({
            taxType: {
              id: item.taxType.id,
              name: item.taxType.name,
              type: item.taxType.type,
              rate: item.taxType.rate
            },
            taxableAmount: item.taxableAmount,
            taxAmount: item.taxAmount,
            jurisdiction: item.jurisdiction,
            isExempt: item.isExempt,
            exemptionReason: item.exemptionReason
          })),
          exemptionsApplied: result.exemptionsApplied,
          jurisdiction: {
            id: result.jurisdiction.id,
            name: result.jurisdiction.name,
            country: result.jurisdiction.country,
            state: result.jurisdiction.state
          },
          calculationDate: result.calculationDate,
          isValid: result.isValid,
          warnings: result.warnings
        }
      });

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Tax calculation performed via API', undefined, undefined, {
        customerId: taxRequest.customerId,
        subtotal: result.subtotal,
        totalTaxAmount: result.totalTaxAmount,
        jurisdiction: result.jurisdiction.name
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax calculation API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Tax calculation failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Get tax rates for a specific address
   * POST /api/tax/rates
   */
  async getTaxRates(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { address, date } = req.body;
      const taxDate = date ? new Date(date) : new Date();

      const jurisdiction = await this.taxCalculationService.getTaxRatesForAddress(address, taxDate);

      res.json({
        success: true,
        data: {
          jurisdiction: {
            id: jurisdiction.id,
            name: jurisdiction.name,
            country: jurisdiction.country,
            state: jurisdiction.state,
            city: jurisdiction.city,
            postalCode: jurisdiction.postalCode
          },
          taxTypes: jurisdiction.taxTypes.map(taxType => ({
            id: taxType.id,
            name: taxType.name,
            type: taxType.type,
            rate: taxType.rate,
            isCompound: taxType.isCompound,
            applicableToProducts: taxType.applicableToProducts,
            applicableToServices: taxType.applicableToServices,
            effectiveDate: taxType.effectiveDate,
            expiryDate: taxType.expiryDate
          })),
          effectiveDate: taxDate
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax rates API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to get tax rates',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Validate tax exemption
   * POST /api/tax/exemption/validate
   */
  async validateTaxExemption(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { customerId, exemptionCode, certificateNumber } = req.body;

      const validation = await this.taxCalculationService.validateTaxExemption(
        customerId,
        exemptionCode,
        certificateNumber
      );

      res.json({
        success: true,
        data: {
          isValid: validation.isValid,
          exemption: validation.exemption ? {
            exemptionType: validation.exemption.exemptionType,
            exemptionCode: validation.exemption.exemptionCode,
            validFrom: validation.exemption.validFrom,
            validUntil: validation.exemption.validUntil,
            applicableJurisdictions: validation.exemption.applicableJurisdictions,
            applicableTaxTypes: validation.exemption.applicableTaxTypes,
            exemptionPercentage: validation.exemption.exemptionPercentage
          } : null,
          validationErrors: validation.validationErrors
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax exemption validation API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Tax exemption validation failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Create tax exemption for customer
   * POST /api/tax/exemption
   */
  async createTaxExemption(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const exemptionData = req.body;

      const result = await this.taxCalculationService.createTaxExemption(exemptionData);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          exemptionId: result.exemptionId
        },
        message: 'Tax exemption created successfully'
      });

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Tax exemption created via API', undefined, undefined, {
        customerId: exemptionData.customerId,
        exemptionType: exemptionData.exemptionType,
        exemptionCode: exemptionData.exemptionCode
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax exemption creation API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Tax exemption creation failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Get tax summary for reporting period
   * GET /api/tax/summary/:organizationId
   */
  async getTaxSummary(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const { startDate, endDate, jurisdiction } = req.query;

      const start = startDate ? new Date(startDate as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const end = endDate ? new Date(endDate as string) : new Date();

      const summary = await this.taxCalculationService.getTaxSummaryForPeriod(
        organizationId,
        start,
        end,
        jurisdiction as string
      );

      res.json({
        success: true,
        data: {
          period: {
            startDate: start.toISOString(),
            endDate: end.toISOString(),
            jurisdiction
          },
          summary: {
            totalTaxCollected: summary.totalTaxCollected,
            totalTaxableAmount: summary.totalTaxableAmount,
            averageTaxRate: summary.totalTaxableAmount > 0 
              ? (summary.totalTaxCollected / summary.totalTaxableAmount) * 100 
              : 0,
            transactionCount: summary.transactionCount,
            exemptionsGranted: summary.exemptionsGranted
          },
          breakdown: {
            byTaxType: summary.taxByType,
            byJurisdiction: summary.taxByJurisdiction
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax summary API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Tax summary generation failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Get tax compliance report
   * GET /api/tax/compliance/:organizationId
   */
  async getTaxComplianceReport(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const { startDate, endDate, reportType = 'summary' } = req.query;

      const start = startDate ? new Date(startDate as string) : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      const end = endDate ? new Date(endDate as string) : new Date();

      // Get tax summary for the period
      const summary = await this.taxCalculationService.getTaxSummaryForPeriod(
        organizationId,
        start,
        end
      );

      // Generate compliance report
      const complianceReport = {
        reportId: `tax_compliance_${Date.now()}`,
        organizationId,
        reportType,
        period: {
          startDate: start.toISOString(),
          endDate: end.toISOString()
        },
        generatedAt: new Date().toISOString(),
        summary: {
          totalTaxLiability: summary.totalTaxCollected,
          totalTaxableRevenue: summary.totalTaxableAmount,
          effectiveTaxRate: summary.totalTaxableAmount > 0 
            ? (summary.totalTaxCollected / summary.totalTaxableAmount) * 100 
            : 0,
          transactionsProcessed: summary.transactionCount,
          exemptionsApplied: summary.exemptionsGranted
        },
        jurisdictionBreakdown: Object.entries(summary.taxByJurisdiction).map(([jurisdiction, data]) => ({
          jurisdiction,
          taxCollected: data.amount,
          taxableAmount: data.taxableAmount,
          effectiveRate: data.taxableAmount > 0 ? (data.amount / data.taxableAmount) * 100 : 0
        })),
        taxTypeBreakdown: Object.entries(summary.taxByType).map(([taxType, data]) => ({
          taxType,
          taxCollected: data.amount,
          taxableAmount: data.taxableAmount,
          nominalRate: data.rate,
          effectiveRate: data.taxableAmount > 0 ? (data.amount / data.taxableAmount) * 100 : 0
        })),
        complianceStatus: {
          isCompliant: true, // This would be determined by actual compliance rules
          issues: [] as string[],
          recommendations: [] as string[]
        }
      };

      res.json({
        success: true,
        data: complianceReport
      });

      logger.log(LogLevel.INFO, LogCategory.ACCOUNTING, 'Tax compliance report generated via API', undefined, undefined, {
        organizationId,
        reportType,
        totalTaxLiability: summary.totalTaxCollected
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax compliance report API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Tax compliance report generation failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * Test tax calculation with sample data
   * POST /api/tax/test
   */
  async testTaxCalculation(req: Request, res: Response): Promise<void> {
    try {
      // Sample tax calculation request
      const sampleRequest: TaxCalculationRequest = {
        customerId: 'sample-customer-id',
        organizationId: 'sample-org-id',
        lineItems: [
          {
            id: 'item1',
            description: 'Sample Product',
            quantity: 2,
            unitPrice: 50.00,
            totalAmount: 100.00,
            productType: 'product'
          },
          {
            id: 'item2',
            description: 'Sample Service',
            quantity: 1,
            unitPrice: 75.00,
            totalAmount: 75.00,
            productType: 'service'
          }
        ],
        billingAddress: {
          street: '123 Main St',
          city: 'San Francisco',
          state: 'CA',
          postalCode: '94105',
          country: 'US'
        },
        transactionDate: new Date(),
        currency: 'USD'
      };

      // Override with any provided data
      const testRequest = { ...sampleRequest, ...req.body };

      const result = await this.taxCalculationService.calculateTax(testRequest);

      res.json({
        success: true,
        data: {
          testRequest,
          calculationResult: {
            subtotal: result.subtotal,
            totalTaxAmount: result.totalTaxAmount,
            totalAmount: result.totalAmount,
            taxBreakdown: result.taxBreakdown,
            jurisdiction: result.jurisdiction.name,
            warnings: result.warnings
          }
        },
        message: 'Tax calculation test completed'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.ACCOUNTING, 'Tax calculation test API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Tax calculation test failed',
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }
}
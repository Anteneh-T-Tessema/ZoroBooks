import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PaymentSecurityService, FraudDetectionRequest } from '../services/PaymentSecurityService';
import { PCIComplianceService } from '../services/PCIComplianceService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class PaymentSecurityController {
  private paymentSecurityService: PaymentSecurityService;
  private pciComplianceService: PCIComplianceService;

  constructor(private em: EntityManager) {
    this.paymentSecurityService = new PaymentSecurityService(em);
    this.pciComplianceService = new PCIComplianceService(em);
  }

  /**
   * Generate secure payment link
   * POST /api/payments/security/payment-link
   */
  async generateSecurePaymentLink(req: Request, res: Response): Promise<void> {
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

      const { customerId, amount, currency, invoiceId, expirationMinutes, metadata } = req.body;

      const paymentLink = await this.paymentSecurityService.generateSecurePaymentLink(
        customerId,
        amount,
        currency,
        invoiceId,
        expirationMinutes,
        metadata
      );

      res.json({
        success: true,
        data: {
          linkId: paymentLink.id,
          url: paymentLink.url,
          expiresAt: paymentLink.expiresAt
        }
      });

      logger.log(LogLevel.INFO, LogCategory.SECURITY, 'Secure payment link generated via API', undefined, undefined, {
        customerId,
        amount,
        currency,
        linkId: paymentLink.id
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Secure payment link generation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to generate secure payment link'
      });
    }
  }

  /**
   * Validate secure payment link
   * GET /api/payments/security/payment-link/:linkId/validate
   */
  async validateSecurePaymentLink(req: Request, res: Response): Promise<void> {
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

      const { linkId } = req.params;
      const { token } = req.query;

      const validation = await this.paymentSecurityService.validateSecurePaymentLink(
        linkId,
        token as string
      );

      if (!validation.isValid) {
        res.status(400).json({
          success: false,
          message: validation.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          isValid: true,
          paymentLink: {
            id: validation.paymentLink!.id,
            amount: validation.paymentLink!.amount,
            currency: validation.paymentLink!.currency,
            customerId: validation.paymentLink!.customerId,
            invoiceId: validation.paymentLink!.invoiceId,
            expiresAt: validation.paymentLink!.expiresAt
          }
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Payment link validation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to validate payment link'
      });
    }
  }

  /**
   * Tokenize payment method
   * POST /api/payments/security/tokenize
   */
  async tokenizePaymentMethod(req: Request, res: Response): Promise<void> {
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

      const tokenizationRequest = req.body;

      const result = await this.paymentSecurityService.tokenizePaymentMethod(tokenizationRequest);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      // Return safe tokenized method data (never return sensitive data)
      res.json({
        success: true,
        data: {
          token: result.token,
          type: result.tokenizedMethod!.type,
          last4: result.tokenizedMethod!.last4,
          brand: result.tokenizedMethod!.brand,
          expiryMonth: result.tokenizedMethod!.expiryMonth,
          expiryYear: result.tokenizedMethod!.expiryYear,
          holderName: result.tokenizedMethod!.holderName
        }
      });

      logger.log(LogLevel.INFO, LogCategory.SECURITY, 'Payment method tokenized via API', undefined, undefined, {
        customerId: tokenizationRequest.customerId,
        type: tokenizationRequest.paymentMethodData.type,
        token: result.token?.substring(0, 8) + '...'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Payment method tokenization failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to tokenize payment method'
      });
    }
  }

  /**
   * Perform fraud detection
   * POST /api/payments/security/fraud-detection
   */
  async performFraudDetection(req: Request, res: Response): Promise<void> {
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

      const fraudRequest: FraudDetectionRequest = {
        ...req.body,
        ipAddress: req.ip,
        userAgent: req.get('User-Agent')
      };

      const fraudResult = await this.paymentSecurityService.detectFraud(fraudRequest);

      res.json({
        success: true,
        data: fraudResult
      });

      logger.log(LogLevel.INFO, LogCategory.SECURITY, 'Fraud detection performed via API', undefined, undefined, {
        customerId: fraudRequest.customerId,
        riskScore: fraudResult.riskScore,
        riskLevel: fraudResult.riskLevel,
        shouldBlock: fraudResult.shouldBlock
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Fraud detection failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to perform fraud detection'
      });
    }
  }

  /**
   * Get PCI compliance status
   * GET /api/payments/security/pci-compliance
   */
  async getPCIComplianceStatus(req: Request, res: Response): Promise<void> {
    try {
      const audit = await this.pciComplianceService.performComplianceAudit();

      res.json({
        success: true,
        data: {
          overallStatus: audit.overallStatus,
          riskLevel: audit.riskLevel,
          compliancePercentage: Math.round(
            (audit.requirements.filter(r => r.status === 'compliant').length / 
             audit.requirements.filter(r => r.status !== 'not_applicable').length) * 100
          ),
          lastAuditDate: audit.timestamp,
          nextAuditDate: audit.nextAuditDate,
          actionItemsCount: audit.actionItems.length
        }
      });

      logger.log(LogLevel.INFO, LogCategory.AUDIT, 'PCI compliance status requested via API', undefined, undefined, {
        overallStatus: audit.overallStatus,
        riskLevel: audit.riskLevel
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'PCI compliance check failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to check PCI compliance status'
      });
    }
  }

  /**
   * Get detailed PCI compliance report
   * GET /api/payments/security/pci-compliance/report
   */
  async getPCIComplianceReport(req: Request, res: Response): Promise<void> {
    try {
      const report = await this.pciComplianceService.generateComplianceReport();

      res.json({
        success: true,
        data: report
      });

      logger.log(LogLevel.INFO, LogCategory.AUDIT, 'PCI compliance report generated via API', undefined, undefined, {
        reportId: report.reportId,
        complianceStatus: report.complianceStatus
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'PCI compliance report generation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to generate PCI compliance report'
      });
    }
  }

  /**
   * Validate sensitive data storage compliance
   * GET /api/payments/security/data-validation
   */
  async validateSensitiveDataStorage(req: Request, res: Response): Promise<void> {
    try {
      const validation = await this.pciComplianceService.validateNoSensitiveDataStorage();

      res.json({
        success: true,
        data: {
          isCompliant: validation.isCompliant,
          violationsCount: validation.violations.length,
          violations: validation.violations,
          recommendations: validation.recommendations
        }
      });

      logger.log(LogLevel.INFO, LogCategory.SECURITY, 'Sensitive data storage validation performed via API', undefined, undefined, {
        isCompliant: validation.isCompliant,
        violationsCount: validation.violations.length
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Sensitive data validation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to validate sensitive data storage'
      });
    }
  }

  /**
   * Enforce data retention policy
   * POST /api/payments/security/data-retention/enforce
   */
  async enforceDataRetentionPolicy(req: Request, res: Response): Promise<void> {
    try {
      const result = await this.pciComplianceService.enforceDataRetentionPolicy();

      res.json({
        success: true,
        data: {
          deletedRecords: result.deletedRecords,
          errors: result.errors,
          hasErrors: result.errors.length > 0
        }
      });

      logger.log(LogLevel.INFO, LogCategory.AUDIT, 'Data retention policy enforced via API', undefined, undefined, {
        deletedRecords: result.deletedRecords,
        errorsCount: result.errors.length
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.SECURITY, 'Data retention policy enforcement failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to enforce data retention policy'
      });
    }
  }

  /**
   * Generate compliance audit log
   * POST /api/payments/security/audit-log
   */
  async generateAuditLog(req: Request, res: Response): Promise<void> {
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

      const { action, userId, paymentId, details } = req.body;

      await this.paymentSecurityService.generateComplianceAuditLog(
        action,
        userId,
        paymentId,
        {
          ...details,
          ipAddress: req.ip,
          userAgent: req.get('User-Agent')
        }
      );

      res.json({
        success: true,
        message: 'Audit log entry created'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.AUDIT, 'Audit log generation failed', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Failed to generate audit log'
      });
    }
  }
}
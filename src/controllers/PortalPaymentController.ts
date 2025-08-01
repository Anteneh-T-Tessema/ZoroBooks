import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { 
  PortalPaymentService, 
  PaymentRequest, 
  NewPaymentMethodData,
  PaymentMethodType 
} from '../services/PortalPaymentService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class PortalPaymentController {
  private paymentService: PortalPaymentService;

  constructor(private em: EntityManager) {
    this.paymentService = new PortalPaymentService(em);
  }

  /**
   * Process payment for invoice
   * POST /api/portal/payments/process
   */
  async processPayment(req: Request, res: Response): Promise<void> {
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

      const paymentRequest: PaymentRequest = req.body;

      const result = await this.paymentService.processPayment(paymentRequest);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error,
          data: {
            status: result.status,
            amount: result.amount,
            currency: result.currency
          }
        });
        return;
      }

      res.json({
        success: true,
        data: result,
        message: 'Payment processed successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Process payment API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Process one-click payment
   * POST /api/portal/payments/one-click
   */
  async processOneClickPayment(req: Request, res: Response): Promise<void> {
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

      const { customerId, invoiceId, paymentMethodId, cvv } = req.body;

      const result = await this.paymentService.processOneClickPayment(
        customerId,
        invoiceId,
        paymentMethodId,
        cvv
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error,
          data: {
            status: result.status,
            amount: result.amount,
            currency: result.currency
          }
        });
        return;
      }

      res.json({
        success: true,
        data: result,
        message: 'One-click payment processed successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'One-click payment API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Save payment method
   * POST /api/portal/payments/methods
   */
  async savePaymentMethod(req: Request, res: Response): Promise<void> {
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

      const { customerId, paymentMethodData, setAsDefault } = req.body;

      const result = await this.paymentService.savePaymentMethod(
        customerId,
        paymentMethodData as NewPaymentMethodData,
        setAsDefault || false
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      // Remove sensitive data from response
      const sanitizedPaymentMethod = {
        ...result.paymentMethod,
        token: undefined
      };

      res.json({
        success: true,
        data: sanitizedPaymentMethod,
        message: 'Payment method saved successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Save payment method API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get customer's saved payment methods
   * GET /api/portal/payments/methods/:customerId
   */
  async getPaymentMethods(req: Request, res: Response): Promise<void> {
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

      const { customerId } = req.params;

      const paymentMethods = await this.paymentService.getPaymentMethods(customerId);

      // Remove sensitive data from response
      const sanitizedMethods = paymentMethods.map(method => ({
        ...method,
        token: undefined
      }));

      res.json({
        success: true,
        data: {
          paymentMethods: sanitizedMethods,
          count: sanitizedMethods.length,
          hasDefault: sanitizedMethods.some(pm => pm.isDefault)
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get payment methods API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Delete payment method
   * DELETE /api/portal/payments/methods/:customerId/:paymentMethodId
   */
  async deletePaymentMethod(req: Request, res: Response): Promise<void> {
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

      const { customerId, paymentMethodId } = req.params;

      const result = await this.paymentService.deletePaymentMethod(customerId, paymentMethodId);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        message: 'Payment method deleted successfully'
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Delete payment method API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get payment confirmation
   * GET /api/portal/payments/:paymentId/confirmation
   */
  async getPaymentConfirmation(req: Request, res: Response): Promise<void> {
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

      const { paymentId } = req.params;

      const confirmation = await this.paymentService.getPaymentConfirmation(paymentId);

      if (!confirmation) {
        res.status(404).json({
          success: false,
          message: 'Payment confirmation not found'
        });
        return;
      }

      res.json({
        success: true,
        data: confirmation
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get payment confirmation API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get payment receipt
   * GET /api/portal/payments/:paymentId/receipt
   */
  async getPaymentReceipt(req: Request, res: Response): Promise<void> {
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

      const { paymentId } = req.params;

      const receipt = await this.paymentService.getPaymentReceipt(paymentId);

      if (!receipt) {
        res.status(404).json({
          success: false,
          message: 'Payment receipt not found'
        });
        return;
      }

      res.json({
        success: true,
        data: receipt
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get payment receipt API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Download payment receipt PDF
   * GET /api/portal/payments/:paymentId/receipt.pdf
   */
  async downloadPaymentReceiptPDF(req: Request, res: Response): Promise<void> {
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

      const { paymentId } = req.params;

      const receipt = await this.paymentService.getPaymentReceipt(paymentId);

      if (!receipt) {
        res.status(404).json({
          success: false,
          message: 'Payment receipt not found'
        });
        return;
      }

      // In production, this would generate and return the actual PDF
      // For now, redirect to a PDF generation service
      res.redirect(`/api/pdf/receipts/${paymentId}`);

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Download receipt PDF API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Validate payment method data
   * POST /api/portal/payments/validate-method
   */
  async validatePaymentMethod(req: Request, res: Response): Promise<void> {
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

      const paymentMethodData: NewPaymentMethodData = req.body;

      // Basic validation (in production, this would be more comprehensive)
      const validation = {
        isValid: true,
        errors: [] as string[],
        warnings: [] as string[],
        suggestions: [] as string[]
      };

      // Validate card number format
      if (paymentMethodData.type === PaymentMethodType.CREDIT_CARD && paymentMethodData.cardNumber) {
        const cardNumber = paymentMethodData.cardNumber.replace(/\s/g, '');
        if (!/^\d{13,19}$/.test(cardNumber)) {
          validation.isValid = false;
          validation.errors.push('Invalid card number format');
        }
      }

      // Validate expiry date
      if (paymentMethodData.expiryMonth && paymentMethodData.expiryYear) {
        const now = new Date();
        const expiry = new Date(paymentMethodData.expiryYear, paymentMethodData.expiryMonth - 1);
        if (expiry < now) {
          validation.isValid = false;
          validation.errors.push('Card has expired');
        }
      }

      res.json({
        success: true,
        data: validation
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Validate payment method API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get payment processing fees
   * GET /api/portal/payments/fees
   */
  async getProcessingFees(req: Request, res: Response): Promise<void> {
    try {
      const { amount, currency = 'USD', paymentMethod = 'credit_card' } = req.query;

      const baseAmount = parseFloat(amount as string) || 0;
      
      // Mock fee calculation - in production, this would use actual provider rates
      let feePercentage = 0.029; // 2.9%
      let fixedFee = 0.30;

      switch (paymentMethod) {
        case 'debit_card':
          feePercentage = 0.025;
          fixedFee = 0.25;
          break;
        case 'bank_account':
          feePercentage = 0.008;
          fixedFee = 0.25;
          break;
        case 'digital_wallet':
          feePercentage = 0.031;
          fixedFee = 0.30;
          break;
      }

      const percentageFee = baseAmount * feePercentage;
      const totalFee = percentageFee + fixedFee;
      const totalAmount = baseAmount + totalFee;

      res.json({
        success: true,
        data: {
          baseAmount,
          fees: {
            percentage: feePercentage * 100,
            percentageFee: Math.round(percentageFee * 100) / 100,
            fixedFee,
            totalFee: Math.round(totalFee * 100) / 100
          },
          totalAmount: Math.round(totalAmount * 100) / 100,
          currency
        }
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Get processing fees API error', undefined, error instanceof Error ? error : undefined);
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }
}
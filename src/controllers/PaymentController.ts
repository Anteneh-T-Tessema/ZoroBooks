import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PaymentService, PaymentServiceConfig, CreatePaymentRequest } from '../services/PaymentService';
import { Payment } from '../models/Payment';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class PaymentController {
  private paymentService: PaymentService;

  constructor(private em: EntityManager) {
    // Initialize payment service with configuration
    const config: PaymentServiceConfig = {
      stripe: {
        secretKey: process.env.STRIPE_SECRET_KEY || '',
        publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
        webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || ''
      },
      paypal: {
        clientId: process.env.PAYPAL_CLIENT_ID || '',
        clientSecret: process.env.PAYPAL_CLIENT_SECRET || '',
        environment: (process.env.PAYPAL_ENVIRONMENT as 'sandbox' | 'live') || 'sandbox'
      },
      defaultGateway: (process.env.DEFAULT_PAYMENT_GATEWAY as 'stripe' | 'paypal') || 'stripe',
      enabledGateways: (process.env.ENABLED_PAYMENT_GATEWAYS?.split(',') as ('stripe' | 'paypal')[]) || ['stripe', 'paypal']
    };

    this.paymentService = new PaymentService(em, config);
  }

  /**
   * Create a payment
   * POST /api/payments
   */
  async createPayment(req: Request, res: Response): Promise<void> {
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

      const paymentRequest: CreatePaymentRequest = req.body;
      const result = await this.paymentService.createPayment(paymentRequest);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      const responseData: any = {
        paymentId: result.payment!.id,
        status: result.payment!.status,
        amount: result.payment!.amount,
        currency: result.payment!.currency,
        gateway: result.payment!.paymentProcessor
      };

      if (result.clientSecret) {
        responseData.clientSecret = result.clientSecret;
      }

      if (result.redirectUrl) {
        responseData.redirectUrl = result.redirectUrl;
      }

      if (result.requiresAction) {
        responseData.requiresAction = true;
      }

      res.json({
        success: true,
        data: responseData
      });

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Payment created via API', {
        paymentId: result.payment!.id,
        amount: paymentRequest.amount,
        currency: paymentRequest.currency,
        gateway: result.payment!.paymentProcessor
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Payment creation API error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Process a refund
   * POST /api/payments/:paymentId/refund
   */
  async processRefund(req: Request, res: Response): Promise<void> {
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
      const { amount, reason } = req.body;

      const result = await this.paymentService.processRefund(paymentId, amount, reason);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        message: 'Refund processed successfully',
        data: {
          refundId: result.refundId
        }
      });

      logger.log(LogCategory.PAYMENT, LogLevel.INFO, 'Refund processed via API', {
        paymentId,
        refundId: result.refundId,
        amount
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Refund processing API error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get payment by ID
   * GET /api/payments/:paymentId
   */
  async getPayment(req: Request, res: Response): Promise<void> {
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
      const result = await this.paymentService.getPaymentStatus(paymentId);

      if (!result.success) {
        res.status(404).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        data: {
          payment: result.payment,
          gatewayStatus: result.gatewayStatus
        }
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Get payment API error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get payments with filtering and pagination
   * GET /api/payments
   */
  async getPayments(req: Request, res: Response): Promise<void> {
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

      const {
        organizationId,
        customerId,
        invoiceId,
        status,
        paymentMethod,
        paymentProcessor,
        startDate,
        endDate,
        page = 1,
        limit = 20,
        sortBy = 'createdAt',
        sortOrder = 'DESC'
      } = req.query;

      // Build filter query
      const where: any = {};
      
      if (organizationId) where.organization = organizationId;
      if (customerId) where.customer = customerId;
      if (invoiceId) where.invoice = invoiceId;
      if (status) where.status = status;
      if (paymentMethod) where.paymentMethod = paymentMethod;
      if (paymentProcessor) where.paymentProcessor = paymentProcessor;
      
      if (startDate && endDate) {
        where.createdAt = {
          $gte: new Date(startDate as string),
          $lte: new Date(endDate as string)
        };
      }

      const offset = (Number(page) - 1) * Number(limit);

      const [payments, total] = await this.em.findAndCount(Payment, where, {
        limit: Number(limit),
        offset,
        orderBy: { [sortBy as string]: sortOrder === 'ASC' ? 'asc' : 'desc' },
        populate: ['invoice', 'customer', 'organization']
      });

      res.json({
        success: true,
        data: payments,
        pagination: {
          page: Number(page),
          limit: Number(limit),
          total,
          totalPages: Math.ceil(total / Number(limit))
        }
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Get payments API error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get payment statistics
   * GET /api/payments/statistics/:organizationId
   */
  async getPaymentStatistics(req: Request, res: Response): Promise<void> {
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
      const { startDate, endDate } = req.query;

      const statistics = await this.paymentService.getPaymentStatistics(
        organizationId as string,
        startDate ? new Date(startDate as string) : undefined,
        endDate ? new Date(endDate as string) : undefined
      );

      res.json({
        success: true,
        data: statistics
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Get payment statistics API error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get available payment gateways
   * GET /api/payments/gateways
   */
  async getAvailableGateways(req: Request, res: Response): Promise<void> {
    try {
      const gateways = this.paymentService.getAvailableGateways();
      
      res.json({
        success: true,
        data: gateways
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Get gateways API error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Test gateway health
   * GET /api/payments/gateways/health
   */
  async testGatewayHealth(req: Request, res: Response): Promise<void> {
    try {
      const { gateway } = req.query;
      const healthResults = await this.paymentService.testGatewayHealth(gateway as string);
      
      res.json({
        success: true,
        data: healthResults
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Gateway health check API error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Handle Stripe webhook
   * POST /api/payments/webhooks/stripe
   */
  async handleStripeWebhook(req: Request, res: Response): Promise<void> {
    try {
      const signature = req.headers['stripe-signature'] as string;
      const payload = req.body;
      const secret = process.env.STRIPE_WEBHOOK_SECRET || '';

      if (!signature) {
        res.status(400).json({
          success: false,
          message: 'Missing Stripe signature'
        });
        return;
      }

      const result = await this.paymentService.handleWebhook('stripe', payload, signature, secret);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        message: 'Webhook processed successfully'
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'Stripe webhook API error', { error });
      res.status(400).json({
        success: false,
        message: 'Webhook processing failed'
      });
    }
  }

  /**
   * Handle PayPal webhook
   * POST /api/payments/webhooks/paypal
   */
  async handlePayPalWebhook(req: Request, res: Response): Promise<void> {
    try {
      const payload = JSON.stringify(req.body);
      const signature = req.headers['paypal-transmission-sig'] as string || '';
      const secret = process.env.PAYPAL_WEBHOOK_SECRET || '';

      const result = await this.paymentService.handleWebhook('paypal', payload, signature, secret);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error
        });
        return;
      }

      res.json({
        success: true,
        message: 'Webhook processed successfully'
      });

    } catch (error) {
      logger.log(LogCategory.PAYMENT, LogLevel.ERROR, 'PayPal webhook API error', { error });
      res.status(400).json({
        success: false,
        message: 'Webhook processing failed'
      });
    }
  }
}
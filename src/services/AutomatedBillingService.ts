import { EntityManager } from '@mikro-orm/core';
import { Customer } from '../models/Customer';
import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';
import { Organization } from '../models/Organization';
import { RecurringInvoice, RecurringInvoiceStatus } from './RecurringBillingService';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface BillingJob {
  id: string;
  recurringInvoiceId: string;
  customerId: string;
  organizationId: string;
  scheduledDate: Date;
  status: BillingJobStatus;
  jobType: BillingJobType;
  attempts: number;
  maxAttempts: number;
  lastAttemptAt?: Date;
  nextAttemptAt?: Date;
  errorMessage?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

export interface BillingResult {
  success: boolean;
  invoiceId?: string;
  paymentId?: string;
  amount?: number;
  error?: string;
  requiresAction?: boolean;
  actionType?: 'payment_method_required' | 'customer_approval' | 'manual_review';
  nextRetryAt?: Date;
}

export interface DunningProcess {
  id: string;
  customerId: string;
  organizationId: string;
  invoiceId: string;
  status: DunningStatus;
  currentStep: number;
  totalSteps: number;
  dunningPlan: DunningPlan;
  startedAt: Date;
  lastActionAt: Date;
  nextActionAt?: Date;
  pausedUntil?: Date;
  completedAt?: Date;
  metadata?: Record<string, any>;
}

export interface DunningPlan {
  id: string;
  name: string;
  description?: string;
  steps: DunningStep[];
  isActive: boolean;
  organizationId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DunningStep {
  stepNumber: number;
  daysAfterDue: number;
  actionType: DunningActionType;
  template: NotificationTemplate;
  escalationLevel: EscalationLevel;
  requiresApproval: boolean;
  stopOnPayment: boolean;
  metadata?: Record<string, any>;
}

export interface NotificationTemplate {
  subject: string;
  body: string;
  channels: NotificationChannel[];
  variables: TemplateVariable[];
}

export interface TemplateVariable {
  name: string;
  description: string;
  type: 'string' | 'number' | 'date' | 'currency';
  required: boolean;
}

export interface PaymentRetryConfig {
  maxRetries: number;
  retryIntervals: number[]; // in hours
  backoffMultiplier: number;
  maxRetryInterval: number; // in hours
  stopOnHardDecline: boolean;
  requiresCustomerAction: string[];
}

export interface BillingFailure {
  id: string;
  billingJobId: string;
  recurringInvoiceId: string;
  customerId: string;
  failureType: FailureType;
  failureReason: string;
  failureCode?: string;
  isRetryable: boolean;
  retryCount: number;
  nextRetryAt?: Date;
  resolvedAt?: Date;
  resolution?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
}

export interface BillingMetrics {
  totalJobs: number;
  successfulJobs: number;
  failedJobs: number;
  retryingJobs: number;
  successRate: number;
  averageProcessingTime: number;
  totalRevenue: number;
  failuresByType: { [key: string]: number };
  dunningProcesses: {
    active: number;
    completed: number;
    paused: number;
  };
}

export enum BillingJobStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  RETRYING = 'retrying',
  CANCELLED = 'cancelled'
}

export enum BillingJobType {
  INVOICE_GENERATION = 'invoice_generation',
  AUTOMATIC_PAYMENT = 'automatic_payment',
  PAYMENT_RETRY = 'payment_retry',
  DUNNING_ACTION = 'dunning_action'
}

export enum DunningStatus {
  ACTIVE = 'active',
  PAUSED = 'paused',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  FAILED = 'failed'
}

export enum DunningActionType {
  EMAIL_REMINDER = 'email_reminder',
  SMS_REMINDER = 'sms_reminder',
  PHONE_CALL = 'phone_call',
  LETTER = 'letter',
  COLLECTION_AGENCY = 'collection_agency',
  LEGAL_ACTION = 'legal_action',
  ACCOUNT_SUSPENSION = 'account_suspension',
  WRITE_OFF = 'write_off'
}

export enum EscalationLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical'
}

export enum NotificationChannel {
  EMAIL = 'email',
  SMS = 'sms',
  PHONE = 'phone',
  MAIL = 'mail',
  IN_APP = 'in_app'
}

export enum FailureType {
  PAYMENT_DECLINED = 'payment_declined',
  PAYMENT_METHOD_EXPIRED = 'payment_method_expired',
  INSUFFICIENT_FUNDS = 'insufficient_funds',
  CUSTOMER_CANCELLED = 'customer_cancelled',
  TECHNICAL_ERROR = 'technical_error',
  FRAUD_DETECTED = 'fraud_detected',
  ACCOUNT_SUSPENDED = 'account_suspended'
}

export class AutomatedBillingService {
  private isProcessing = false;
  private jobQueue: BillingJob[] = [];
  private retryConfig: PaymentRetryConfig = {
    maxRetries: 5,
    retryIntervals: [1, 4, 24, 72, 168], // 1h, 4h, 1d, 3d, 1w
    backoffMultiplier: 1.5,
    maxRetryInterval: 168, // 1 week
    stopOnHardDecline: true,
    requiresCustomerAction: ['card_expired', 'payment_method_required']
  };

  constructor(private em: EntityManager) {
    this.startBillingProcessor();
  }

  /**
   * Process scheduled billing jobs
   */
  async processBillingJobs(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    try {
      // Get pending billing jobs
      const pendingJobs = await this.getPendingBillingJobs();

      logger.log(LogLevel.INFO, LogCategory.API, 'Processing billing jobs', undefined, undefined, {
        jobCount: pendingJobs.length
      });

      for (const job of pendingJobs) {
        await this.processBillingJob(job);
      }

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Billing job processing failed', undefined, error instanceof Error ? error : undefined);
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Generate invoice from recurring billing
   */
  async generateRecurringInvoice(recurringInvoiceId: string): Promise<BillingResult> {
    try {
      // Get recurring invoice configuration
      const recurringInvoice = await this.getRecurringInvoice(recurringInvoiceId);
      if (!recurringInvoice) {
        return { success: false, error: 'Recurring invoice not found' };
      }

      if (recurringInvoice.status !== RecurringInvoiceStatus.ACTIVE) {
        return { success: false, error: 'Recurring invoice is not active' };
      }

      // Get customer and organization
      const customer = await this.em.findOne(Customer, { id: recurringInvoice.customerId });
      const organization = await this.em.findOne(Organization, { id: recurringInvoice.organizationId });

      if (!customer || !organization) {
        return { success: false, error: 'Customer or organization not found' };
      }

      // Generate invoice
      const invoice = new Invoice();
      invoice.id = this.generateId('inv');
      invoice.customer = customer;
      invoice.organization = organization;
      invoice.invoiceNumber = await this.generateInvoiceNumber(organization.id);
      invoice.issueDate = new Date();
      invoice.dueDate = new Date(Date.now() + recurringInvoice.invoiceTemplate.dueInDays * 24 * 60 * 60 * 1000);
      invoice.status = 'sent';
      invoice.currency = recurringInvoice.invoiceTemplate.currency;
      invoice.paymentTerms = recurringInvoice.invoiceTemplate.paymentTerms;
      invoice.notes = recurringInvoice.invoiceTemplate.notes;

      // Calculate amounts
      const subtotal = recurringInvoice.invoiceTemplate.lineItems.reduce((sum, item) => {
        return sum + (item.quantity * item.unitPrice);
      }, 0);

      const taxAmount = this.calculateTaxAmount(subtotal, recurringInvoice.invoiceTemplate.taxConfiguration);
      const discountAmount = this.calculateDiscountAmount(subtotal, recurringInvoice.pricing.discounts || []);

      invoice.subtotal = subtotal;
      invoice.taxAmount = taxAmount;
      invoice.discountAmount = discountAmount;
      invoice.total = subtotal + taxAmount - discountAmount;
      invoice.amountPaid = 0;

      // Set metadata
      invoice.metadata = {
        recurringInvoiceId,
        generatedAutomatically: true,
        billingCycle: this.getBillingCycleDescription(recurringInvoice.schedule)
      };

      // Save invoice
      await this.em.persistAndFlush(invoice);

      // Update recurring invoice
      await this.updateRecurringInvoice(recurringInvoiceId, {
        lastBillingDate: new Date(),
        nextBillingDate: this.calculateNextBillingDate(recurringInvoice.schedule),
        totalInvoicesGenerated: recurringInvoice.totalInvoicesGenerated + 1
      });

      // Send invoice notification if enabled
      if (recurringInvoice.settings.autoSend) {
        await this.sendInvoiceNotification(invoice.id);
      }

      // Schedule automatic payment if enabled
      if (recurringInvoice.settings.requirePaymentMethod) {
        await this.scheduleAutomaticPayment(invoice.id, recurringInvoice.settings);
      }

      logger.log(LogLevel.INFO, LogCategory.API, 'Recurring invoice generated', undefined, undefined, {
        invoiceId: invoice.id,
        recurringInvoiceId,
        amount: invoice.total,
        customerId: customer.id
      });

      return {
        success: true,
        invoiceId: invoice.id,
        amount: invoice.total
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to generate recurring invoice', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate invoice'
      };
    }
  }

  /**
   * Process automatic payment
   */
  async processAutomaticPayment(invoiceId: string): Promise<BillingResult> {
    try {
      const invoice = await this.em.findOne(Invoice, { id: invoiceId }, {
        populate: ['customer', 'organization']
      });

      if (!invoice) {
        return { success: false, error: 'Invoice not found' };
      }

      if (invoice.status === 'paid') {
        return { success: true, paymentId: 'already_paid' };
      }

      // Get customer's default payment method
      const paymentMethod = await this.getDefaultPaymentMethod(invoice.customer.id);
      if (!paymentMethod) {
        return {
          success: false,
          error: 'No payment method available',
          requiresAction: true,
          actionType: 'payment_method_required'
        };
      }

      // Process payment
      const paymentResult = await this.processPayment(invoice, paymentMethod);

      if (paymentResult.success) {
        // Update invoice status
        invoice.amountPaid += paymentResult.amount || 0;
        if (invoice.amountPaid >= invoice.total) {
          invoice.status = 'paid';
        } else {
          invoice.status = 'partial';
        }
        await this.em.persistAndFlush(invoice);

        // Send payment confirmation
        await this.sendPaymentConfirmation(paymentResult.paymentId!);

        logger.log(LogLevel.INFO, LogCategory.API, 'Automatic payment processed', undefined, undefined, {
          invoiceId,
          paymentId: paymentResult.paymentId,
          amount: paymentResult.amount
        });
      } else {
        // Handle payment failure
        await this.handlePaymentFailure(invoiceId, paymentResult.error || 'Payment failed');
      }

      return paymentResult;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Automatic payment processing failed', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Payment processing failed'
      };
    }
  }

  /**
   * Handle payment failure and initiate retry/dunning process
   */
  async handlePaymentFailure(
    invoiceId: string,
    failureReason: string,
    failureCode?: string
  ): Promise<void> {
    try {
      const invoice = await this.em.findOne(Invoice, { id: invoiceId }, {
        populate: ['customer', 'organization']
      });

      if (!invoice) {
        logger.log(LogLevel.ERROR, LogCategory.API, 'Invoice not found for payment failure handling', undefined, undefined, { invoiceId });
        return;
      }

      // Determine failure type
      const failureType = this.determineFailureType(failureReason, failureCode);

      // Create billing failure record
      const billingFailure: BillingFailure = {
        id: this.generateId('bf'),
        billingJobId: this.generateId('job'),
        recurringInvoiceId: invoice.metadata?.recurringInvoiceId || '',
        customerId: invoice.customer.id,
        failureType,
        failureReason,
        failureCode,
        isRetryable: this.isRetryableFailure(failureType),
        retryCount: 0,
        createdAt: new Date()
      };

      // Save failure record
      await this.saveBillingFailure(billingFailure);

      // Schedule retry if retryable
      if (billingFailure.isRetryable) {
        await this.schedulePaymentRetry(invoiceId, billingFailure);
      } else {
        // Start dunning process for non-retryable failures
        await this.startDunningProcess(invoiceId);
      }

      // Send failure notification
      await this.sendPaymentFailureNotification(invoiceId, failureReason);

      logger.log(LogLevel.WARN, LogCategory.API, 'Payment failure handled', undefined, undefined, {
        invoiceId,
        failureType,
        failureReason,
        isRetryable: billingFailure.isRetryable
      });

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to handle payment failure', undefined, error instanceof Error ? error : undefined);
    }
  }

  /**
   * Start dunning process for overdue invoice
   */
  async startDunningProcess(invoiceId: string): Promise<{ success: boolean; dunningProcessId?: string; error?: string }> {
    try {
      const invoice = await this.em.findOne(Invoice, { id: invoiceId }, {
        populate: ['customer', 'organization']
      });

      if (!invoice) {
        return { success: false, error: 'Invoice not found' };
      }

      // Get dunning plan for organization
      const dunningPlan = await this.getDunningPlan(invoice.organization.id);
      if (!dunningPlan) {
        return { success: false, error: 'No dunning plan configured' };
      }

      // Check if dunning process already exists
      const existingProcess = await this.getDunningProcess(invoiceId);
      if (existingProcess && existingProcess.status === DunningStatus.ACTIVE) {
        return { success: false, error: 'Dunning process already active' };
      }

      // Create dunning process
      const dunningProcess: DunningProcess = {
        id: this.generateId('dp'),
        customerId: invoice.customer.id,
        organizationId: invoice.organization.id,
        invoiceId,
        status: DunningStatus.ACTIVE,
        currentStep: 0,
        totalSteps: dunningPlan.steps.length,
        dunningPlan,
        startedAt: new Date(),
        lastActionAt: new Date(),
        nextActionAt: this.calculateNextDunningAction(dunningPlan.steps[0], invoice.dueDate)
      };

      // Save dunning process
      await this.saveDunningProcess(dunningProcess);

      // Schedule first dunning action
      await this.scheduleDunningAction(dunningProcess.id, 0);

      logger.log(LogLevel.INFO, LogCategory.API, 'Dunning process started', undefined, undefined, {
        dunningProcessId: dunningProcess.id,
        invoiceId,
        customerId: invoice.customer.id,
        totalSteps: dunningProcess.totalSteps
      });

      return {
        success: true,
        dunningProcessId: dunningProcess.id
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to start dunning process', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to start dunning process'
      };
    }
  }

  /**
   * Process dunning action
   */
  async processDunningAction(dunningProcessId: string, stepNumber: number): Promise<BillingResult> {
    try {
      const dunningProcess = await this.getDunningProcess('', dunningProcessId);
      if (!dunningProcess) {
        return { success: false, error: 'Dunning process not found' };
      }

      if (dunningProcess.status !== DunningStatus.ACTIVE) {
        return { success: false, error: 'Dunning process is not active' };
      }

      const step = dunningProcess.dunningPlan.steps[stepNumber];
      if (!step) {
        return { success: false, error: 'Dunning step not found' };
      }

      // Check if invoice is still unpaid
      const invoice = await this.em.findOne(Invoice, { id: dunningProcess.invoiceId });
      if (!invoice || invoice.status === 'paid') {
        // Complete dunning process
        await this.completeDunningProcess(dunningProcessId, 'invoice_paid');
        return { success: true };
      }

      // Execute dunning action
      const actionResult = await this.executeDunningAction(dunningProcess, step);

      if (actionResult.success) {
        // Update dunning process
        dunningProcess.currentStep = stepNumber + 1;
        dunningProcess.lastActionAt = new Date();

        if (dunningProcess.currentStep >= dunningProcess.totalSteps) {
          // Complete dunning process
          await this.completeDunningProcess(dunningProcessId, 'all_steps_completed');
        } else {
          // Schedule next action
          const nextStep = dunningProcess.dunningPlan.steps[dunningProcess.currentStep];
          dunningProcess.nextActionAt = this.calculateNextDunningAction(nextStep, invoice.dueDate);
          await this.scheduleDunningAction(dunningProcessId, dunningProcess.currentStep);
        }

        await this.saveDunningProcess(dunningProcess);
      }

      return actionResult;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Dunning action processing failed', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Dunning action failed'
      };
    }
  }

  /**
   * Get billing metrics
   */
  async getBillingMetrics(
    organizationId: string,
    startDate: Date,
    endDate: Date
  ): Promise<BillingMetrics> {
    try {
      // In production, these would be actual database queries
      const metrics: BillingMetrics = {
        totalJobs: 0,
        successfulJobs: 0,
        failedJobs: 0,
        retryingJobs: 0,
        successRate: 0,
        averageProcessingTime: 0,
        totalRevenue: 0,
        failuresByType: {},
        dunningProcesses: {
          active: 0,
          completed: 0,
          paused: 0
        }
      };

      // Calculate success rate
      if (metrics.totalJobs > 0) {
        metrics.successRate = (metrics.successfulJobs / metrics.totalJobs) * 100;
      }

      return metrics;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get billing metrics', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  // Private helper methods
  private async processBillingJob(job: BillingJob): Promise<void> {
    try {
      job.status = BillingJobStatus.PROCESSING;
      job.lastAttemptAt = new Date();
      job.attempts++;

      let result: BillingResult;

      switch (job.jobType) {
        case BillingJobType.INVOICE_GENERATION:
          result = await this.generateRecurringInvoice(job.recurringInvoiceId);
          break;
        case BillingJobType.AUTOMATIC_PAYMENT:
          result = await this.processAutomaticPayment(job.metadata?.invoiceId);
          break;
        case BillingJobType.PAYMENT_RETRY:
          result = await this.processAutomaticPayment(job.metadata?.invoiceId);
          break;
        case BillingJobType.DUNNING_ACTION:
          result = await this.processDunningAction(job.metadata?.dunningProcessId, job.metadata?.stepNumber);
          break;
        default:
          result = { success: false, error: 'Unknown job type' };
      }

      if (result.success) {
        job.status = BillingJobStatus.COMPLETED;
      } else {
        if (job.attempts < job.maxAttempts && this.shouldRetryJob(result.error || '')) {
          job.status = BillingJobStatus.RETRYING;
          job.nextAttemptAt = this.calculateNextRetry(job.attempts);
        } else {
          job.status = BillingJobStatus.FAILED;
          job.errorMessage = result.error;
        }
      }

      job.updatedAt = new Date();
      await this.saveBillingJob(job);

    } catch (error) {
      job.status = BillingJobStatus.FAILED;
      job.errorMessage = error instanceof Error ? error.message : 'Unknown error';
      job.updatedAt = new Date();
      await this.saveBillingJob(job);

      logger.log(LogLevel.ERROR, LogCategory.API, 'Billing job processing failed', undefined, error instanceof Error ? error : undefined);
    }
  }

  private async getPendingBillingJobs(): Promise<BillingJob[]> {
    // In production, query from database
    return this.jobQueue.filter(job => 
      job.status === BillingJobStatus.PENDING || 
      (job.status === BillingJobStatus.RETRYING && job.nextAttemptAt && job.nextAttemptAt <= new Date())
    );
  }

  private async getRecurringInvoice(recurringInvoiceId: string): Promise<RecurringInvoice | null> {
    // In production, query from database
    return null;
  }

  private async updateRecurringInvoice(recurringInvoiceId: string, updates: any): Promise<void> {
    // In production, update in database
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Recurring invoice updated', undefined, undefined, {
      recurringInvoiceId,
      updates
    });
  }

  private async generateInvoiceNumber(organizationId: string): Promise<string> {
    // In production, generate sequential invoice number
    return `INV-${Date.now().toString().slice(-6)}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;
  }

  private calculateTaxAmount(subtotal: number, taxConfig: any): number {
    // Mock tax calculation
    return subtotal * 0.08; // 8% tax
  }

  private calculateDiscountAmount(subtotal: number, discounts: any[]): number {
    // Mock discount calculation
    return 0;
  }

  private getBillingCycleDescription(schedule: any): string {
    return 'Monthly';
  }

  private calculateNextBillingDate(schedule: any): Date {
    // Mock next billing date calculation
    const nextDate = new Date();
    nextDate.setMonth(nextDate.getMonth() + 1);
    return nextDate;
  }

  private async sendInvoiceNotification(invoiceId: string): Promise<void> {
    // In production, integrate with notification service
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Invoice notification sent', undefined, undefined, { invoiceId });
  }

  private async scheduleAutomaticPayment(invoiceId: string, settings: any): Promise<void> {
    // Create billing job for automatic payment
    const job: BillingJob = {
      id: this.generateId('job'),
      recurringInvoiceId: '',
      customerId: '',
      organizationId: '',
      scheduledDate: new Date(),
      status: BillingJobStatus.PENDING,
      jobType: BillingJobType.AUTOMATIC_PAYMENT,
      attempts: 0,
      maxAttempts: 3,
      metadata: { invoiceId },
      createdAt: new Date(),
      updatedAt: new Date()
    };

    this.jobQueue.push(job);
  }

  private async getDefaultPaymentMethod(customerId: string): Promise<any> {
    // In production, query customer's default payment method
    return {
      id: 'pm_mock',
      type: 'credit_card',
      lastFour: '4242'
    };
  }

  private async processPayment(invoice: Invoice, paymentMethod: any): Promise<BillingResult> {
    // Mock payment processing
    const success = Math.random() > 0.2; // 80% success rate

    if (success) {
      const payment = new Payment();
      payment.id = this.generateId('pay');
      payment.customer = invoice.customer;
      payment.organization = invoice.organization;
      payment.invoice = invoice;
      payment.amount = invoice.total - invoice.amountPaid;
      payment.currency = invoice.currency;
      payment.paymentMethod = `${paymentMethod.type} ending in ${paymentMethod.lastFour}`;
      payment.status = 'completed';
      payment.paymentDate = new Date();
      payment.transactionId = this.generateId('txn');

      await this.em.persistAndFlush(payment);

      return {
        success: true,
        paymentId: payment.id,
        amount: payment.amount
      };
    } else {
      return {
        success: false,
        error: 'Payment declined'
      };
    }
  }

  private async sendPaymentConfirmation(paymentId: string): Promise<void> {
    // In production, send payment confirmation
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Payment confirmation sent', undefined, undefined, { paymentId });
  }

  private determineFailureType(failureReason: string, failureCode?: string): FailureType {
    if (failureReason.includes('declined')) return FailureType.PAYMENT_DECLINED;
    if (failureReason.includes('expired')) return FailureType.PAYMENT_METHOD_EXPIRED;
    if (failureReason.includes('insufficient')) return FailureType.INSUFFICIENT_FUNDS;
    return FailureType.TECHNICAL_ERROR;
  }

  private isRetryableFailure(failureType: FailureType): boolean {
    const retryableTypes = [
      FailureType.TECHNICAL_ERROR,
      FailureType.INSUFFICIENT_FUNDS
    ];
    return retryableTypes.includes(failureType);
  }

  private async schedulePaymentRetry(invoiceId: string, billingFailure: BillingFailure): Promise<void> {
    const retryInterval = this.retryConfig.retryIntervals[billingFailure.retryCount] || this.retryConfig.maxRetryInterval;
    const nextRetryAt = new Date(Date.now() + retryInterval * 60 * 60 * 1000);

    const retryJob: BillingJob = {
      id: this.generateId('job'),
      recurringInvoiceId: billingFailure.recurringInvoiceId,
      customerId: billingFailure.customerId,
      organizationId: '',
      scheduledDate: nextRetryAt,
      status: BillingJobStatus.PENDING,
      jobType: BillingJobType.PAYMENT_RETRY,
      attempts: 0,
      maxAttempts: 1,
      metadata: { invoiceId, billingFailureId: billingFailure.id },
      createdAt: new Date(),
      updatedAt: new Date()
    };

    this.jobQueue.push(retryJob);
    billingFailure.nextRetryAt = nextRetryAt;
  }

  private async sendPaymentFailureNotification(invoiceId: string, failureReason: string): Promise<void> {
    // In production, send payment failure notification
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Payment failure notification sent', undefined, undefined, {
      invoiceId,
      failureReason
    });
  }

  private async getDunningPlan(organizationId: string): Promise<DunningPlan | null> {
    // In production, query from database
    // Return mock dunning plan
    return {
      id: 'dp_default',
      name: 'Default Dunning Plan',
      description: 'Standard dunning process',
      steps: [
        {
          stepNumber: 1,
          daysAfterDue: 1,
          actionType: DunningActionType.EMAIL_REMINDER,
          template: {
            subject: 'Payment Reminder',
            body: 'Your payment is overdue',
            channels: [NotificationChannel.EMAIL],
            variables: []
          },
          escalationLevel: EscalationLevel.LOW,
          requiresApproval: false,
          stopOnPayment: true
        },
        {
          stepNumber: 2,
          daysAfterDue: 7,
          actionType: DunningActionType.SMS_REMINDER,
          template: {
            subject: 'Urgent Payment Required',
            body: 'Your payment is seriously overdue',
            channels: [NotificationChannel.SMS],
            variables: []
          },
          escalationLevel: EscalationLevel.MEDIUM,
          requiresApproval: false,
          stopOnPayment: true
        },
        {
          stepNumber: 3,
          daysAfterDue: 14,
          actionType: DunningActionType.PHONE_CALL,
          template: {
            subject: 'Final Notice',
            body: 'This is your final notice before collection',
            channels: [NotificationChannel.PHONE],
            variables: []
          },
          escalationLevel: EscalationLevel.HIGH,
          requiresApproval: true,
          stopOnPayment: true
        }
      ],
      isActive: true,
      organizationId,
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }

  private async getDunningProcess(invoiceId: string, dunningProcessId?: string): Promise<DunningProcess | null> {
    // In production, query from database
    return null;
  }

  private calculateNextDunningAction(step: DunningStep, dueDate: Date): Date {
    const nextActionDate = new Date(dueDate);
    nextActionDate.setDate(nextActionDate.getDate() + step.daysAfterDue);
    return nextActionDate;
  }

  private async scheduleDunningAction(dunningProcessId: string, stepNumber: number): Promise<void> {
    const job: BillingJob = {
      id: this.generateId('job'),
      recurringInvoiceId: '',
      customerId: '',
      organizationId: '',
      scheduledDate: new Date(),
      status: BillingJobStatus.PENDING,
      jobType: BillingJobType.DUNNING_ACTION,
      attempts: 0,
      maxAttempts: 1,
      metadata: { dunningProcessId, stepNumber },
      createdAt: new Date(),
      updatedAt: new Date()
    };

    this.jobQueue.push(job);
  }

  private async executeDunningAction(dunningProcess: DunningProcess, step: DunningStep): Promise<BillingResult> {
    try {
      // Execute the dunning action based on type
      switch (step.actionType) {
        case DunningActionType.EMAIL_REMINDER:
          await this.sendDunningEmail(dunningProcess, step);
          break;
        case DunningActionType.SMS_REMINDER:
          await this.sendDunningSMS(dunningProcess, step);
          break;
        case DunningActionType.PHONE_CALL:
          await this.scheduleDunningCall(dunningProcess, step);
          break;
        case DunningActionType.ACCOUNT_SUSPENSION:
          await this.suspendCustomerAccount(dunningProcess.customerId);
          break;
        default:
          logger.log(LogLevel.WARN, LogCategory.API, 'Unknown dunning action type', undefined, undefined, {
            actionType: step.actionType
          });
      }

      return { success: true };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Dunning action failed'
      };
    }
  }

  private async sendDunningEmail(dunningProcess: DunningProcess, step: DunningStep): Promise<void> {
    // In production, send dunning email
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Dunning email sent', undefined, undefined, {
      dunningProcessId: dunningProcess.id,
      stepNumber: step.stepNumber
    });
  }

  private async sendDunningSMS(dunningProcess: DunningProcess, step: DunningStep): Promise<void> {
    // In production, send dunning SMS
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Dunning SMS sent', undefined, undefined, {
      dunningProcessId: dunningProcess.id,
      stepNumber: step.stepNumber
    });
  }

  private async scheduleDunningCall(dunningProcess: DunningProcess, step: DunningStep): Promise<void> {
    // In production, schedule dunning call
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Dunning call scheduled', undefined, undefined, {
      dunningProcessId: dunningProcess.id,
      stepNumber: step.stepNumber
    });
  }

  private async suspendCustomerAccount(customerId: string): Promise<void> {
    // In production, suspend customer account
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Customer account suspended', undefined, undefined, { customerId });
  }

  private async completeDunningProcess(dunningProcessId: string, reason: string): Promise<void> {
    // In production, update dunning process status
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Dunning process completed', undefined, undefined, {
      dunningProcessId,
      reason
    });
  }

  private shouldRetryJob(error: string): boolean {
    const nonRetryableErrors = ['customer_cancelled', 'fraud_detected'];
    return !nonRetryableErrors.some(err => error.includes(err));
  }

  private calculateNextRetry(attempts: number): Date {
    const baseInterval = this.retryConfig.retryIntervals[attempts - 1] || this.retryConfig.maxRetryInterval;
    const backoffInterval = baseInterval * Math.pow(this.retryConfig.backoffMultiplier, attempts - 1);
    const finalInterval = Math.min(backoffInterval, this.retryConfig.maxRetryInterval);
    
    return new Date(Date.now() + finalInterval * 60 * 60 * 1000);
  }

  private startBillingProcessor(): void {
    // Process billing jobs every 5 minutes
    setInterval(async () => {
      await this.processBillingJobs();
    }, 5 * 60 * 1000);
  }

  private async saveBillingJob(job: BillingJob): Promise<void> {
    // In production, save to database
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Billing job saved', undefined, undefined, {
      jobId: job.id,
      status: job.status
    });
  }

  private async saveBillingFailure(failure: BillingFailure): Promise<void> {
    // In production, save to database
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Billing failure saved', undefined, undefined, {
      failureId: failure.id,
      failureType: failure.failureType
    });
  }

  private async saveDunningProcess(process: DunningProcess): Promise<void> {
    // In production, save to database
    logger.log(LogLevel.DEBUG, LogCategory.API, 'Dunning process saved', undefined, undefined, {
      processId: process.id,
      status: process.status
    });
  }

  private generateId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}
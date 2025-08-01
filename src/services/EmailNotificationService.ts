import { EntityManager } from '@mikro-orm/core';
import { Invoice } from '../models/Invoice';
import { Customer } from '../models/Customer';
import { Payment } from '../models/Payment';
import { Organization } from '../models/Organization';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface EmailTemplate {
  id: string;
  name: string;
  type: EmailTemplateType;
  subject: string;
  htmlContent: string;
  textContent: string;
  variables: string[];
  organizationId: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface EmailNotification {
  id: string;
  templateId: string;
  recipientEmail: string;
  recipientName?: string;
  subject: string;
  htmlContent: string;
  textContent: string;
  status: EmailStatus;
  sentAt?: Date;
  deliveredAt?: Date;
  openedAt?: Date;
  clickedAt?: Date;
  bouncedAt?: Date;
  errorMessage?: string;
  trackingId: string;
  metadata?: Record<string, any>;
  organizationId: string;
  createdAt: Date;
}

export enum EmailTemplateType {
  INVOICE_CREATED = 'invoice_created',
  INVOICE_SENT = 'invoice_sent',
  INVOICE_REMINDER = 'invoice_reminder',
  INVOICE_OVERDUE = 'invoice_overdue',
  PAYMENT_RECEIVED = 'payment_received',
  PAYMENT_FAILED = 'payment_failed',
  PAYMENT_REFUNDED = 'payment_refunded',
  WELCOME = 'welcome',
  PASSWORD_RESET = 'password_reset',
  CUSTOM = 'custom'
}

export enum EmailStatus {
  PENDING = 'pending',
  SENT = 'sent',
  DELIVERED = 'delivered',
  OPENED = 'opened',
  CLICKED = 'clicked',
  BOUNCED = 'bounced',
  FAILED = 'failed'
}

export interface EmailProvider {
  name: string;
  sendEmail(notification: EmailNotification): Promise<{ success: boolean; messageId?: string; error?: string }>;
  isHealthy(): Promise<boolean>;
}

export interface EmailTrackingData {
  notificationId: string;
  event: 'delivered' | 'opened' | 'clicked' | 'bounced';
  timestamp: Date;
  userAgent?: string;
  ipAddress?: string;
  linkUrl?: string;
  metadata?: Record<string, any>;
}

export class EmailNotificationService {
  private emailProviders: Map<string, EmailProvider> = new Map();
  private templateCache: Map<string, EmailTemplate> = new Map();
  private notificationQueue: EmailNotification[] = [];
  private isProcessing = false;

  constructor(private em: EntityManager) {
    this.initializeEmailProviders();
    this.startQueueProcessor();
  }

  /**
   * Send invoice notification
   */
  async sendInvoiceNotification(
    invoiceId: string,
    templateType: EmailTemplateType,
    customVariables?: Record<string, any>
  ): Promise<{ success: boolean; notificationId?: string; error?: string }> {
    try {
      const invoice = await this.em.findOne(Invoice, { id: invoiceId }, {
        populate: ['customer', 'organization', 'lineItems']
      });

      if (!invoice) {
        return { success: false, error: 'Invoice not found' };
      }

      // Get email template
      const template = await this.getEmailTemplate(templateType, invoice.organization.id);
      if (!template) {
        return { success: false, error: 'Email template not found' };
      }

      // Prepare template variables
      const variables = {
        customer_name: invoice.customer.contactName,
        customer_email: invoice.customer.email,
        invoice_number: invoice.invoiceNumber,
        invoice_date: invoice.createdAt.toLocaleDateString(),
        due_date: invoice.dueDate.toLocaleDateString(),
        subtotal: invoice.subtotal.toFixed(2),
        tax_amount: invoice.taxAmount.toFixed(2),
        total_amount: invoice.total.toFixed(2),
        currency: invoice.currency,
        organization_name: invoice.organization.name,
        organization_email: invoice.organization.email,
        payment_url: `${process.env.BASE_URL}/payment/invoice/${invoice.id}`,
        invoice_url: `${process.env.BASE_URL}/invoice/${invoice.id}`,
        ...customVariables
      };

      // Render template
      const renderedTemplate = this.renderTemplate(template, variables);

      // Create notification
      const notification: EmailNotification = {
        id: this.generateNotificationId(),
        templateId: template.id,
        recipientEmail: invoice.customer.email,
        recipientName: invoice.customer.contactName,
        subject: renderedTemplate.subject,
        htmlContent: renderedTemplate.htmlContent,
        textContent: renderedTemplate.textContent,
        status: EmailStatus.PENDING,
        trackingId: this.generateTrackingId(),
        metadata: {
          invoiceId: invoice.id,
          customerId: invoice.customer.id,
          templateType,
          variables
        },
        organizationId: invoice.organization.id,
        createdAt: new Date()
      };

      // Queue notification for sending
      this.notificationQueue.push(notification);

      logger.log(LogLevel.INFO, LogCategory.API, 'Invoice notification queued', undefined, undefined, {
        invoiceId,
        templateType,
        recipientEmail: invoice.customer.email,
        notificationId: notification.id
      });

      return {
        success: true,
        notificationId: notification.id
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to send invoice notification', undefined, error instanceof Error ? error : undefined, {
        invoiceId,
        templateType
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to send notification'
      };
    }
  }

  /**
   * Send payment notification
   */
  async sendPaymentNotification(
    paymentId: string,
    templateType: EmailTemplateType,
    customVariables?: Record<string, any>
  ): Promise<{ success: boolean; notificationId?: string; error?: string }> {
    try {
      const payment = await this.em.findOne(Payment, { id: paymentId }, {
        populate: ['customer', 'organization', 'invoice']
      });

      if (!payment) {
        return { success: false, error: 'Payment not found' };
      }

      // Get email template
      const template = await this.getEmailTemplate(templateType, payment.organization.id);
      if (!template) {
        return { success: false, error: 'Email template not found' };
      }

      // Prepare template variables
      const variables = {
        customer_name: payment.customer.contactName,
        customer_email: payment.customer.email,
        payment_amount: payment.amount.toFixed(2),
        currency: payment.currency,
        payment_date: (payment.processedAt || payment.createdAt).toLocaleDateString(),
        payment_method: payment.paymentMethod,
        payment_processor: payment.paymentProcessor,
        transaction_id: payment.processorTransactionId || payment.id,
        invoice_number: payment.invoice?.invoiceNumber || 'N/A',
        organization_name: payment.organization.name,
        organization_email: payment.organization.email,
        receipt_url: `${process.env.BASE_URL}/receipt/${payment.id}`,
        ...customVariables
      };

      // Render template
      const renderedTemplate = this.renderTemplate(template, variables);

      // Create notification
      const notification: EmailNotification = {
        id: this.generateNotificationId(),
        templateId: template.id,
        recipientEmail: payment.customer.email,
        recipientName: payment.customer.contactName,
        subject: renderedTemplate.subject,
        htmlContent: renderedTemplate.htmlContent,
        textContent: renderedTemplate.textContent,
        status: EmailStatus.PENDING,
        trackingId: this.generateTrackingId(),
        metadata: {
          paymentId: payment.id,
          customerId: payment.customer.id,
          invoiceId: payment.invoice?.id,
          templateType,
          variables
        },
        organizationId: payment.organization.id,
        createdAt: new Date()
      };

      // Queue notification for sending
      this.notificationQueue.push(notification);

      logger.log(LogLevel.INFO, LogCategory.API, 'Payment notification queued', undefined, undefined, {
        paymentId,
        templateType,
        recipientEmail: payment.customer.email,
        notificationId: notification.id
      });

      return {
        success: true,
        notificationId: notification.id
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to send payment notification', undefined, error instanceof Error ? error : undefined, {
        paymentId,
        templateType
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to send notification'
      };
    }
  }  /**

   * Send custom notification
   */
  async sendCustomNotification(
    recipientEmail: string,
    recipientName: string,
    templateId: string,
    variables: Record<string, any>,
    organizationId: string
  ): Promise<{ success: boolean; notificationId?: string; error?: string }> {
    try {
      // Get email template
      const template = await this.getEmailTemplateById(templateId);
      if (!template) {
        return { success: false, error: 'Email template not found' };
      }

      // Render template
      const renderedTemplate = this.renderTemplate(template, variables);

      // Create notification
      const notification: EmailNotification = {
        id: this.generateNotificationId(),
        templateId: template.id,
        recipientEmail,
        recipientName,
        subject: renderedTemplate.subject,
        htmlContent: renderedTemplate.htmlContent,
        textContent: renderedTemplate.textContent,
        status: EmailStatus.PENDING,
        trackingId: this.generateTrackingId(),
        metadata: {
          templateType: EmailTemplateType.CUSTOM,
          variables
        },
        organizationId,
        createdAt: new Date()
      };

      // Queue notification for sending
      this.notificationQueue.push(notification);

      return {
        success: true,
        notificationId: notification.id
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to send custom notification', undefined, error instanceof Error ? error : undefined);

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to send notification'
      };
    }
  }

  /**
   * Track email event (opened, clicked, bounced, etc.)
   */
  async trackEmailEvent(trackingData: EmailTrackingData): Promise<{ success: boolean; error?: string }> {
    try {
      // Find notification by tracking ID
      const notification = this.findNotificationByTrackingId(trackingData.notificationId);
      if (!notification) {
        return { success: false, error: 'Notification not found' };
      }

      // Update notification status based on event
      switch (trackingData.event) {
        case 'delivered':
          notification.status = EmailStatus.DELIVERED;
          notification.deliveredAt = trackingData.timestamp;
          break;
        case 'opened':
          notification.status = EmailStatus.OPENED;
          notification.openedAt = trackingData.timestamp;
          break;
        case 'clicked':
          notification.status = EmailStatus.CLICKED;
          notification.clickedAt = trackingData.timestamp;
          break;
        case 'bounced':
          notification.status = EmailStatus.BOUNCED;
          notification.bouncedAt = trackingData.timestamp;
          break;
      }

      // Store tracking metadata
      notification.metadata = {
        ...notification.metadata,
        tracking: {
          ...notification.metadata?.tracking,
          [trackingData.event]: {
            timestamp: trackingData.timestamp,
            userAgent: trackingData.userAgent,
            ipAddress: trackingData.ipAddress,
            linkUrl: trackingData.linkUrl,
            metadata: trackingData.metadata
          }
        }
      };

      logger.log(LogLevel.INFO, LogCategory.API, 'Email event tracked', undefined, undefined, {
        notificationId: trackingData.notificationId,
        event: trackingData.event,
        timestamp: trackingData.timestamp
      });

      return { success: true };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to track email event', undefined, error instanceof Error ? error : undefined);

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to track event'
      };
    }
  }

  /**
   * Get notification status
   */
  async getNotificationStatus(notificationId: string): Promise<{
    success: boolean;
    notification?: EmailNotification;
    error?: string;
  }> {
    try {
      const notification = this.findNotificationById(notificationId);
      if (!notification) {
        return { success: false, error: 'Notification not found' };
      }

      return {
        success: true,
        notification
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get notification status'
      };
    }
  }

  /**
   * Get email analytics
   */
  async getEmailAnalytics(organizationId: string, days: number = 30): Promise<{
    totalSent: number;
    totalDelivered: number;
    totalOpened: number;
    totalClicked: number;
    totalBounced: number;
    deliveryRate: number;
    openRate: number;
    clickRate: number;
    bounceRate: number;
    byTemplate: Record<string, {
      sent: number;
      delivered: number;
      opened: number;
      clicked: number;
      bounced: number;
    }>;
  }> {
    try {
      // In a real implementation, this would query from database
      // For now, return mock analytics
      const analytics = {
        totalSent: 0,
        totalDelivered: 0,
        totalOpened: 0,
        totalClicked: 0,
        totalBounced: 0,
        deliveryRate: 0,
        openRate: 0,
        clickRate: 0,
        bounceRate: 0,
        byTemplate: {} as Record<string, any>
      };

      // Calculate rates
      if (analytics.totalSent > 0) {
        analytics.deliveryRate = (analytics.totalDelivered / analytics.totalSent) * 100;
        analytics.bounceRate = (analytics.totalBounced / analytics.totalSent) * 100;
      }

      if (analytics.totalDelivered > 0) {
        analytics.openRate = (analytics.totalOpened / analytics.totalDelivered) * 100;
        analytics.clickRate = (analytics.totalClicked / analytics.totalDelivered) * 100;
      }

      return analytics;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get email analytics', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Create or update email template
   */
  async createEmailTemplate(template: Omit<EmailTemplate, 'id' | 'createdAt' | 'updatedAt'>): Promise<{
    success: boolean;
    templateId?: string;
    error?: string;
  }> {
    try {
      const templateId = this.generateTemplateId();
      const emailTemplate: EmailTemplate = {
        ...template,
        id: templateId,
        createdAt: new Date(),
        updatedAt: new Date()
      };

      // Store template (in production, this would be in database)
      this.templateCache.set(templateId, emailTemplate);

      logger.log(LogLevel.INFO, LogCategory.API, 'Email template created', undefined, undefined, {
        templateId,
        type: template.type,
        organizationId: template.organizationId
      });

      return {
        success: true,
        templateId
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to create email template', undefined, error instanceof Error ? error : undefined);

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create template'
      };
    }
  }

  /**
   * Schedule reminder notifications for overdue invoices
   */
  async scheduleOverdueReminders(): Promise<{ success: boolean; remindersScheduled: number; error?: string }> {
    try {
      // Get overdue invoices
      const overdueInvoices = await this.em.find(Invoice, {
        status: { $in: ['SENT', 'PARTIALLY_PAID'] },
        dueDate: { $lt: new Date() }
      }, {
        populate: ['customer', 'organization']
      });

      let remindersScheduled = 0;

      for (const invoice of overdueInvoices) {
        // Check if reminder was already sent recently
        const lastReminderSent = invoice.metadata?.lastReminderSent;
        if (lastReminderSent) {
          const daysSinceLastReminder = Math.floor(
            (Date.now() - new Date(lastReminderSent).getTime()) / (1000 * 60 * 60 * 24)
          );
          
          // Send reminder every 7 days
          if (daysSinceLastReminder < 7) {
            continue;
          }
        }

        // Calculate days overdue
        const daysOverdue = Math.floor(
          (Date.now() - invoice.dueDate.getTime()) / (1000 * 60 * 60 * 24)
        );

        // Send reminder
        const result = await this.sendInvoiceNotification(
          invoice.id,
          EmailTemplateType.INVOICE_OVERDUE,
          { days_overdue: daysOverdue.toString() }
        );

        if (result.success) {
          // Update invoice metadata
          invoice.metadata = {
            ...invoice.metadata,
            lastReminderSent: new Date().toISOString(),
            reminderCount: (invoice.metadata?.reminderCount || 0) + 1
          };
          
          remindersScheduled++;
        }
      }

      // Save updated invoices
      await this.em.flush();

      logger.log(LogLevel.INFO, LogCategory.API, 'Overdue reminders scheduled', undefined, undefined, {
        overdueInvoices: overdueInvoices.length,
        remindersScheduled
      });

      return {
        success: true,
        remindersScheduled
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to schedule overdue reminders', undefined, error instanceof Error ? error : undefined);

      return {
        success: false,
        remindersScheduled: 0,
        error: error instanceof Error ? error.message : 'Failed to schedule reminders'
      };
    }
  }

  // Private helper methods
  private initializeEmailProviders(): void {
    // Initialize SendGrid provider
    if (process.env.SENDGRID_API_KEY) {
      this.emailProviders.set('sendgrid', new SendGridProvider(process.env.SENDGRID_API_KEY));
    }

    // Initialize AWS SES provider
    if (process.env.AWS_SES_REGION) {
      this.emailProviders.set('ses', new SESProvider({
        region: process.env.AWS_SES_REGION,
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
      }));
    }

    // Initialize mock provider for testing
    this.emailProviders.set('mock', new MockEmailProvider());
  }

  private startQueueProcessor(): void {
    setInterval(async () => {
      if (!this.isProcessing && this.notificationQueue.length > 0) {
        await this.processNotificationQueue();
      }
    }, 5000); // Process queue every 5 seconds
  }

  private async processNotificationQueue(): Promise<void> {
    this.isProcessing = true;

    try {
      const batchSize = 10;
      const batch = this.notificationQueue.splice(0, batchSize);

      for (const notification of batch) {
        await this.sendNotification(notification);
      }

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Queue processing failed', undefined, error instanceof Error ? error : undefined);
    } finally {
      this.isProcessing = false;
    }
  }

  private async sendNotification(notification: EmailNotification): Promise<void> {
    try {
      // Try each email provider until one succeeds
      for (const [name, provider] of this.emailProviders.entries()) {
        try {
          const result = await provider.sendEmail(notification);
          
          if (result.success) {
            notification.status = EmailStatus.SENT;
            notification.sentAt = new Date();
            notification.metadata = {
              ...notification.metadata,
              provider: name,
              messageId: result.messageId
            };

            logger.log(LogLevel.INFO, LogCategory.API, 'Email notification sent', undefined, undefined, {
              notificationId: notification.id,
              provider: name,
              recipientEmail: notification.recipientEmail
            });

            return;
          }
        } catch (error) {
          logger.log(LogLevel.WARN, LogCategory.API, `Email provider ${name} failed`, undefined, error instanceof Error ? error : undefined);
          continue;
        }
      }

      // All providers failed
      notification.status = EmailStatus.FAILED;
      notification.errorMessage = 'All email providers failed';

    } catch (error) {
      notification.status = EmailStatus.FAILED;
      notification.errorMessage = error instanceof Error ? error.message : 'Unknown error';
    }
  }

  private async getEmailTemplate(type: EmailTemplateType, organizationId: string): Promise<EmailTemplate | null> {
    // In production, this would query from database
    // For now, return default templates
    return this.getDefaultTemplate(type, organizationId);
  }

  private async getEmailTemplateById(templateId: string): Promise<EmailTemplate | null> {
    return this.templateCache.get(templateId) || null;
  }

  private getDefaultTemplate(type: EmailTemplateType, organizationId: string): EmailTemplate {
    const templates: Record<EmailTemplateType, Partial<EmailTemplate>> = {
      [EmailTemplateType.INVOICE_CREATED]: {
        name: 'Invoice Created',
        subject: 'New Invoice #{invoice_number} from {organization_name}',
        htmlContent: `
          <h2>Invoice #{invoice_number}</h2>
          <p>Dear {customer_name},</p>
          <p>A new invoice has been created for you.</p>
          <p><strong>Amount:</strong> {currency} {total_amount}</p>
          <p><strong>Due Date:</strong> {due_date}</p>
          <p><a href="{invoice_url}">View Invoice</a> | <a href="{payment_url}">Pay Now</a></p>
        `,
        textContent: `Invoice #{invoice_number}\n\nDear {customer_name},\n\nA new invoice has been created for you.\n\nAmount: {currency} {total_amount}\nDue Date: {due_date}\n\nView Invoice: {invoice_url}\nPay Now: {payment_url}`
      },
      [EmailTemplateType.INVOICE_SENT]: {
        name: 'Invoice Sent',
        subject: 'Invoice #{invoice_number} - Due {due_date}',
        htmlContent: `
          <h2>Invoice #{invoice_number}</h2>
          <p>Dear {customer_name},</p>
          <p>Please find your invoice attached.</p>
          <p><strong>Amount Due:</strong> {currency} {total_amount}</p>
          <p><strong>Due Date:</strong> {due_date}</p>
          <p><a href="{payment_url}" style="background: #007cba; color: white; padding: 10px 20px; text-decoration: none;">Pay Now</a></p>
        `,
        textContent: `Invoice #{invoice_number}\n\nDear {customer_name},\n\nPlease find your invoice details below.\n\nAmount Due: {currency} {total_amount}\nDue Date: {due_date}\n\nPay Now: {payment_url}`
      },
      [EmailTemplateType.INVOICE_REMINDER]: {
        name: 'Invoice Reminder',
        subject: 'Reminder: Invoice #{invoice_number} Due Soon',
        htmlContent: `
          <h2>Payment Reminder</h2>
          <p>Dear {customer_name},</p>
          <p>This is a friendly reminder that invoice #{invoice_number} is due on {due_date}.</p>
          <p><strong>Amount Due:</strong> {currency} {total_amount}</p>
          <p><a href="{payment_url}" style="background: #007cba; color: white; padding: 10px 20px; text-decoration: none;">Pay Now</a></p>
        `,
        textContent: `Payment Reminder\n\nDear {customer_name},\n\nThis is a friendly reminder that invoice #{invoice_number} is due on {due_date}.\n\nAmount Due: {currency} {total_amount}\n\nPay Now: {payment_url}`
      },
      [EmailTemplateType.INVOICE_OVERDUE]: {
        name: 'Invoice Overdue',
        subject: 'OVERDUE: Invoice #{invoice_number} - {days_overdue} days past due',
        htmlContent: `
          <h2 style="color: #d32f2f;">Invoice Overdue</h2>
          <p>Dear {customer_name},</p>
          <p>Invoice #{invoice_number} is now <strong>{days_overdue} days overdue</strong>.</p>
          <p><strong>Amount Due:</strong> {currency} {total_amount}</p>
          <p>Please make payment immediately to avoid any service interruption.</p>
          <p><a href="{payment_url}" style="background: #d32f2f; color: white; padding: 10px 20px; text-decoration: none;">Pay Now</a></p>
        `,
        textContent: `Invoice Overdue\n\nDear {customer_name},\n\nInvoice #{invoice_number} is now {days_overdue} days overdue.\n\nAmount Due: {currency} {total_amount}\n\nPlease make payment immediately.\n\nPay Now: {payment_url}`
      },
      [EmailTemplateType.PAYMENT_RECEIVED]: {
        name: 'Payment Received',
        subject: 'Payment Received - Thank You!',
        htmlContent: `
          <h2>Payment Received</h2>
          <p>Dear {customer_name},</p>
          <p>Thank you! We have received your payment.</p>
          <p><strong>Amount:</strong> {currency} {payment_amount}</p>
          <p><strong>Date:</strong> {payment_date}</p>
          <p><strong>Transaction ID:</strong> {transaction_id}</p>
          <p><a href="{receipt_url}">View Receipt</a></p>
        `,
        textContent: `Payment Received\n\nDear {customer_name},\n\nThank you! We have received your payment.\n\nAmount: {currency} {payment_amount}\nDate: {payment_date}\nTransaction ID: {transaction_id}\n\nView Receipt: {receipt_url}`
      },
      [EmailTemplateType.PAYMENT_FAILED]: {
        name: 'Payment Failed',
        subject: 'Payment Failed - Action Required',
        htmlContent: `
          <h2 style="color: #d32f2f;">Payment Failed</h2>
          <p>Dear {customer_name},</p>
          <p>We were unable to process your payment for invoice #{invoice_number}.</p>
          <p><strong>Amount:</strong> {currency} {payment_amount}</p>
          <p>Please try again or contact us for assistance.</p>
          <p><a href="{payment_url}" style="background: #007cba; color: white; padding: 10px 20px; text-decoration: none;">Try Again</a></p>
        `,
        textContent: `Payment Failed\n\nDear {customer_name},\n\nWe were unable to process your payment for invoice #{invoice_number}.\n\nAmount: {currency} {payment_amount}\n\nPlease try again: {payment_url}`
      },
      [EmailTemplateType.PAYMENT_REFUNDED]: {
        name: 'Payment Refunded',
        subject: 'Refund Processed',
        htmlContent: `
          <h2>Refund Processed</h2>
          <p>Dear {customer_name},</p>
          <p>Your refund has been processed successfully.</p>
          <p><strong>Refund Amount:</strong> {currency} {payment_amount}</p>
          <p><strong>Date:</strong> {payment_date}</p>
          <p>The refund will appear in your account within 3-5 business days.</p>
        `,
        textContent: `Refund Processed\n\nDear {customer_name},\n\nYour refund has been processed successfully.\n\nRefund Amount: {currency} {payment_amount}\nDate: {payment_date}\n\nThe refund will appear in your account within 3-5 business days.`
      },
      [EmailTemplateType.WELCOME]: {
        name: 'Welcome',
        subject: 'Welcome to {organization_name}!',
        htmlContent: `
          <h2>Welcome!</h2>
          <p>Dear {customer_name},</p>
          <p>Welcome to {organization_name}! We're excited to have you as a customer.</p>
          <p>You can view your invoices and make payments anytime through our customer portal.</p>
        `,
        textContent: `Welcome!\n\nDear {customer_name},\n\nWelcome to {organization_name}! We're excited to have you as a customer.\n\nYou can view your invoices and make payments anytime through our customer portal.`
      },
      [EmailTemplateType.PASSWORD_RESET]: {
        name: 'Password Reset',
        subject: 'Password Reset Request',
        htmlContent: `
          <h2>Password Reset</h2>
          <p>Dear {customer_name},</p>
          <p>You requested a password reset. Click the link below to reset your password:</p>
          <p><a href="{reset_url}">Reset Password</a></p>
          <p>This link will expire in 24 hours.</p>
        `,
        textContent: `Password Reset\n\nDear {customer_name},\n\nYou requested a password reset. Use this link to reset your password:\n\n{reset_url}\n\nThis link will expire in 24 hours.`
      },
      [EmailTemplateType.CUSTOM]: {
        name: 'Custom Template',
        subject: 'Custom Email',
        htmlContent: '<p>Custom email content</p>',
        textContent: 'Custom email content'
      }
    };

    const template = templates[type];
    return {
      id: `default_${type}_${organizationId}`,
      name: template.name!,
      type,
      subject: template.subject!,
      htmlContent: template.htmlContent!,
      textContent: template.textContent!,
      variables: this.extractVariables(template.htmlContent! + template.textContent!),
      organizationId,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date()
    };
  }

  private renderTemplate(template: EmailTemplate, variables: Record<string, any>): {
    subject: string;
    htmlContent: string;
    textContent: string;
  } {
    let subject = template.subject;
    let htmlContent = template.htmlContent;
    let textContent = template.textContent;

    // Replace variables in template
    for (const [key, value] of Object.entries(variables)) {
      const placeholder = `{${key}}`;
      const stringValue = String(value);
      
      subject = subject.replace(new RegExp(placeholder, 'g'), stringValue);
      htmlContent = htmlContent.replace(new RegExp(placeholder, 'g'), stringValue);
      textContent = textContent.replace(new RegExp(placeholder, 'g'), stringValue);
    }

    return {
      subject,
      htmlContent,
      textContent
    };
  }

  private extractVariables(content: string): string[] {
    const matches = content.match(/\{([^}]+)\}/g);
    if (!matches) return [];
    
    return [...new Set(matches.map(match => match.slice(1, -1)))];
  }

  private generateNotificationId(): string {
    return `notification_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateTemplateId(): string {
    return `template_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateTrackingId(): string {
    return `track_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private findNotificationById(notificationId: string): EmailNotification | null {
    // In production, this would query from database
    return null;
  }

  private findNotificationByTrackingId(trackingId: string): EmailNotification | null {
    // In production, this would query from database
    return null;
  }
}

// Email provider implementations
class MockEmailProvider implements EmailProvider {
  name = 'Mock Email Provider';

  async sendEmail(notification: EmailNotification): Promise<{ success: boolean; messageId?: string; error?: string }> {
    // Simulate email sending
    return {
      success: true,
      messageId: `mock_${Date.now()}`
    };
  }

  async isHealthy(): Promise<boolean> {
    return true;
  }
}

class SendGridProvider implements EmailProvider {
  name = 'SendGrid';

  constructor(private apiKey: string) {}

  async sendEmail(notification: EmailNotification): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
      // Implementation would use SendGrid API
      // For now, return mock success
      return {
        success: true,
        messageId: `sendgrid_${Date.now()}`
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'SendGrid error'
      };
    }
  }

  async isHealthy(): Promise<boolean> {
    return true;
  }
}

class SESProvider implements EmailProvider {
  name = 'AWS SES';

  constructor(private config: { region: string; accessKeyId?: string; secretAccessKey?: string }) {}

  async sendEmail(notification: EmailNotification): Promise<{ success: boolean; messageId?: string; error?: string }> {
    try {
      // Implementation would use AWS SES API
      // For now, return mock success
      return {
        success: true,
        messageId: `ses_${Date.now()}`
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'SES error'
      };
    }
  }

  async isHealthy(): Promise<boolean> {
    return true;
  }
}
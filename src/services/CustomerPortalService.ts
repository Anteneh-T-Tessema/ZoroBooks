import { EntityManager } from '@mikro-orm/core';
import { Customer } from '../models/Customer';
import { Invoice } from '../models/Invoice';
import { Payment } from '../models/Payment';
import { Organization } from '../models/Organization';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export interface CustomerDashboard {
  customer: CustomerProfile;
  summary: DashboardSummary;
  recentInvoices: InvoiceOverview[];
  recentPayments: PaymentOverview[];
  accountBalance: AccountBalance;
  notifications: PortalNotification[];
  quickActions: QuickAction[];
}

export interface CustomerProfile {
  id: string;
  customerNumber: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  billingAddress: Address;
  shippingAddress?: Address;
  taxId?: string;
  paymentTerms: string;
  creditLimit?: number;
  preferredCurrency: string;
  language: string;
  timezone: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Address {
  street1: string;
  street2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface DashboardSummary {
  totalInvoices: number;
  paidInvoices: number;
  pendingInvoices: number;
  overdueInvoices: number;
  totalAmountOwed: number;
  totalAmountPaid: number;
  averagePaymentTime: number; // in days
  creditUtilization?: number; // percentage if credit limit exists
  lastPaymentDate?: Date;
  nextDueDate?: Date;
}

export interface InvoiceOverview {
  id: string;
  invoiceNumber: string;
  issueDate: Date;
  dueDate: Date;
  total: number;
  amountPaid: number;
  amountDue: number;
  status: InvoiceStatus;
  currency: string;
  description?: string;
  canPay: boolean;
  canDownload: boolean;
  paymentUrl?: string;
  downloadUrl?: string;
}

export interface PaymentOverview {
  id: string;
  invoiceId?: string;
  invoiceNumber?: string;
  amount: number;
  currency: string;
  paymentDate: Date;
  paymentMethod: string;
  status: PaymentStatus;
  transactionId?: string;
  receiptUrl?: string;
  refundable: boolean;
}

export interface AccountBalance {
  currentBalance: number;
  availableCredit?: number;
  creditLimit?: number;
  currency: string;
  lastUpdated: Date;
  breakdown: BalanceBreakdown[];
}

export interface BalanceBreakdown {
  category: 'current' | 'overdue_30' | 'overdue_60' | 'overdue_90' | 'overdue_90_plus';
  amount: number;
  count: number;
  description: string;
}

export interface PortalNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  isRead: boolean;
  actionUrl?: string;
  actionText?: string;
  createdAt: Date;
  expiresAt?: Date;
}

export interface QuickAction {
  id: string;
  title: string;
  description: string;
  icon: string;
  url: string;
  enabled: boolean;
  badge?: string;
}

export interface InvoiceDetails extends InvoiceOverview {
  organization: {
    name: string;
    address: Address;
    phone?: string;
    email?: string;
    website?: string;
    taxId?: string;
    logo?: string;
  };
  customer: {
    name: string;
    address: Address;
  };
  lineItems: InvoiceLineItem[];
  taxDetails: TaxDetail[];
  paymentHistory: PaymentOverview[];
  notes?: string;
  terms?: string;
  pdfUrl?: string;
  paymentInstructions?: string;
}

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  taxRate?: number;
  taxAmount?: number;
}

export interface TaxDetail {
  name: string;
  rate: number;
  amount: number;
  jurisdiction?: string;
}

export interface PaymentHistory {
  payments: PaymentOverview[];
  totalCount: number;
  summary: {
    totalPaid: number;
    averageAmount: number;
    paymentMethods: { [method: string]: number };
    monthlyTotals: { [month: string]: number };
  };
}

export interface ProfileUpdateRequest {
  name?: string;
  email?: string;
  phone?: string;
  company?: string;
  billingAddress?: Partial<Address>;
  shippingAddress?: Partial<Address>;
  language?: string;
  timezone?: string;
  preferredCurrency?: string;
}

export enum InvoiceStatus {
  DRAFT = 'draft',
  SENT = 'sent',
  VIEWED = 'viewed',
  PARTIAL = 'partial',
  PAID = 'paid',
  OVERDUE = 'overdue',
  CANCELLED = 'cancelled'
}

export enum PaymentStatus {
  PENDING = 'pending',
  PROCESSING = 'processing',
  COMPLETED = 'completed',
  FAILED = 'failed',
  CANCELLED = 'cancelled',
  REFUNDED = 'refunded'
}

export enum NotificationType {
  INVOICE_CREATED = 'invoice_created',
  INVOICE_DUE = 'invoice_due',
  INVOICE_OVERDUE = 'invoice_overdue',
  PAYMENT_RECEIVED = 'payment_received',
  PAYMENT_FAILED = 'payment_failed',
  ACCOUNT_UPDATE = 'account_update',
  SYSTEM_MAINTENANCE = 'system_maintenance'
}

export class CustomerPortalService {
  constructor(private em: EntityManager) {}

  /**
   * Get customer dashboard data
   */
  async getCustomerDashboard(customerId: string): Promise<CustomerDashboard> {
    try {
      const customer = await this.em.findOne(Customer, { id: customerId });
      if (!customer) {
        throw new Error('Customer not found');
      }

      // Get customer profile
      const profile = await this.getCustomerProfile(customerId);

      // Get dashboard summary
      const summary = await this.getDashboardSummary(customerId);

      // Get recent invoices (last 5)
      const recentInvoices = await this.getRecentInvoices(customerId, 5);

      // Get recent payments (last 5)
      const recentPayments = await this.getRecentPayments(customerId, 5);

      // Get account balance
      const accountBalance = await this.getAccountBalance(customerId);

      // Get notifications
      const notifications = await this.getPortalNotifications(customerId);

      // Get quick actions
      const quickActions = this.getQuickActions(customerId, summary);

      const dashboard: CustomerDashboard = {
        customer: profile,
        summary,
        recentInvoices,
        recentPayments,
        accountBalance,
        notifications,
        quickActions
      };

      logger.log(LogLevel.INFO, LogCategory.API, 'Customer dashboard loaded', undefined, undefined, {
        customerId,
        invoiceCount: recentInvoices.length,
        paymentCount: recentPayments.length,
        balance: accountBalance.currentBalance
      });

      return dashboard;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to load customer dashboard', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Get customer profile
   */
  async getCustomerProfile(customerId: string): Promise<CustomerProfile> {
    try {
      const customer = await this.em.findOne(Customer, { id: customerId });
      if (!customer) {
        throw new Error('Customer not found');
      }

      // In production, this would map from the actual Customer entity
      const profile: CustomerProfile = {
        id: customer.id,
        customerNumber: customer.customerNumber,
        name: customer.name,
        email: customer.email,
        phone: customer.phone,
        company: customer.company,
        billingAddress: {
          street1: customer.billingAddress?.street1 || '',
          street2: customer.billingAddress?.street2,
          city: customer.billingAddress?.city || '',
          state: customer.billingAddress?.state || '',
          postalCode: customer.billingAddress?.postalCode || '',
          country: customer.billingAddress?.country || 'US'
        },
        shippingAddress: customer.shippingAddress ? {
          street1: customer.shippingAddress.street1,
          street2: customer.shippingAddress.street2,
          city: customer.shippingAddress.city,
          state: customer.shippingAddress.state,
          postalCode: customer.shippingAddress.postalCode,
          country: customer.shippingAddress.country
        } : undefined,
        taxId: customer.taxId,
        paymentTerms: customer.paymentTerms || 'Net 30',
        creditLimit: customer.creditLimit,
        preferredCurrency: customer.currency || 'USD',
        language: customer.language || 'en',
        timezone: customer.timezone || 'America/New_York',
        isActive: customer.isActive,
        createdAt: customer.createdAt,
        updatedAt: customer.updatedAt
      };

      return profile;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get customer profile', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Get dashboard summary statistics
   */
  async getDashboardSummary(customerId: string): Promise<DashboardSummary> {
    try {
      // In production, these would be actual database queries
      const invoices = await this.em.find(Invoice, { customer: customerId });
      const payments = await this.em.find(Payment, { customer: customerId });

      const totalInvoices = invoices.length;
      const paidInvoices = invoices.filter(inv => inv.status === 'paid').length;
      const pendingInvoices = invoices.filter(inv => ['sent', 'viewed'].includes(inv.status)).length;
      const overdueInvoices = invoices.filter(inv => inv.status === 'overdue').length;

      const totalAmountOwed = invoices
        .filter(inv => inv.status !== 'paid')
        .reduce((sum, inv) => sum + (inv.total - inv.amountPaid), 0);

      const totalAmountPaid = payments
        .filter(pay => pay.status === 'completed')
        .reduce((sum, pay) => sum + pay.amount, 0);

      // Calculate average payment time (mock calculation)
      const averagePaymentTime = 15; // days

      const lastPayment = payments
        .filter(pay => pay.status === 'completed')
        .sort((a, b) => b.paymentDate.getTime() - a.paymentDate.getTime())[0];

      const nextDueInvoice = invoices
        .filter(inv => inv.status !== 'paid')
        .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];

      const summary: DashboardSummary = {
        totalInvoices,
        paidInvoices,
        pendingInvoices,
        overdueInvoices,
        totalAmountOwed,
        totalAmountPaid,
        averagePaymentTime,
        lastPaymentDate: lastPayment?.paymentDate,
        nextDueDate: nextDueInvoice?.dueDate
      };

      return summary;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get dashboard summary', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Get recent invoices for customer
   */
  async getRecentInvoices(customerId: string, limit: number = 10): Promise<InvoiceOverview[]> {
    try {
      const invoices = await this.em.find(Invoice, 
        { customer: customerId }, 
        { 
          orderBy: { createdAt: 'DESC' },
          limit
        }
      );

      const invoiceOverviews: InvoiceOverview[] = invoices.map(invoice => ({
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        total: invoice.total,
        amountPaid: invoice.amountPaid,
        amountDue: invoice.total - invoice.amountPaid,
        status: invoice.status as InvoiceStatus,
        currency: invoice.currency,
        description: invoice.description,
        canPay: invoice.status !== 'paid' && invoice.status !== 'cancelled',
        canDownload: true,
        paymentUrl: `/portal/invoices/${invoice.id}/pay`,
        downloadUrl: `/portal/invoices/${invoice.id}/download`
      }));

      return invoiceOverviews;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get recent invoices', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Get recent payments for customer
   */
  async getRecentPayments(customerId: string, limit: number = 10): Promise<PaymentOverview[]> {
    try {
      const payments = await this.em.find(Payment, 
        { customer: customerId }, 
        { 
          orderBy: { paymentDate: 'DESC' },
          limit,
          populate: ['invoice']
        }
      );

      const paymentOverviews: PaymentOverview[] = payments.map(payment => ({
        id: payment.id,
        invoiceId: payment.invoice?.id,
        invoiceNumber: payment.invoice?.invoiceNumber,
        amount: payment.amount,
        currency: payment.currency,
        paymentDate: payment.paymentDate,
        paymentMethod: payment.paymentMethod,
        status: payment.status as PaymentStatus,
        transactionId: payment.transactionId,
        receiptUrl: `/portal/payments/${payment.id}/receipt`,
        refundable: payment.status === 'completed' && this.isRefundable(payment.paymentDate)
      }));

      return paymentOverviews;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get recent payments', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Get account balance breakdown
   */
  async getAccountBalance(customerId: string): Promise<AccountBalance> {
    try {
      const customer = await this.em.findOne(Customer, { id: customerId });
      if (!customer) {
        throw new Error('Customer not found');
      }

      const invoices = await this.em.find(Invoice, { 
        customer: customerId,
        status: { $ne: 'paid' }
      });

      const currentBalance = invoices.reduce((sum, inv) => sum + (inv.total - inv.amountPaid), 0);

      // Calculate aging breakdown
      const now = new Date();
      const breakdown: BalanceBreakdown[] = [
        {
          category: 'current',
          amount: 0,
          count: 0,
          description: 'Current (0-30 days)'
        },
        {
          category: 'overdue_30',
          amount: 0,
          count: 0,
          description: 'Overdue 31-60 days'
        },
        {
          category: 'overdue_60',
          amount: 0,
          count: 0,
          description: 'Overdue 61-90 days'
        },
        {
          category: 'overdue_90',
          amount: 0,
          count: 0,
          description: 'Overdue 91-120 days'
        },
        {
          category: 'overdue_90_plus',
          amount: 0,
          count: 0,
          description: 'Overdue 120+ days'
        }
      ];

      invoices.forEach(invoice => {
        const daysOverdue = Math.floor((now.getTime() - invoice.dueDate.getTime()) / (1000 * 60 * 60 * 24));
        const amount = invoice.total - invoice.amountPaid;

        if (daysOverdue <= 0) {
          breakdown[0].amount += amount;
          breakdown[0].count++;
        } else if (daysOverdue <= 60) {
          breakdown[1].amount += amount;
          breakdown[1].count++;
        } else if (daysOverdue <= 90) {
          breakdown[2].amount += amount;
          breakdown[2].count++;
        } else if (daysOverdue <= 120) {
          breakdown[3].amount += amount;
          breakdown[3].count++;
        } else {
          breakdown[4].amount += amount;
          breakdown[4].count++;
        }
      });

      const accountBalance: AccountBalance = {
        currentBalance,
        availableCredit: customer.creditLimit ? customer.creditLimit - currentBalance : undefined,
        creditLimit: customer.creditLimit,
        currency: customer.currency || 'USD',
        lastUpdated: new Date(),
        breakdown: breakdown.filter(b => b.amount > 0 || b.count > 0)
      };

      return accountBalance;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get account balance', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }  /*
*
   * Get detailed invoice information
   */
  async getInvoiceDetails(customerId: string, invoiceId: string): Promise<InvoiceDetails> {
    try {
      const invoice = await this.em.findOne(Invoice, 
        { id: invoiceId, customer: customerId }, 
        { populate: ['customer', 'organization', 'lineItems'] }
      );

      if (!invoice) {
        throw new Error('Invoice not found');
      }

      // Get payment history for this invoice
      const payments = await this.em.find(Payment, { invoice: invoiceId });

      const invoiceDetails: InvoiceDetails = {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        total: invoice.total,
        amountPaid: invoice.amountPaid,
        amountDue: invoice.total - invoice.amountPaid,
        status: invoice.status as InvoiceStatus,
        currency: invoice.currency,
        description: invoice.description,
        canPay: invoice.status !== 'paid' && invoice.status !== 'cancelled',
        canDownload: true,
        paymentUrl: `/portal/invoices/${invoice.id}/pay`,
        downloadUrl: `/portal/invoices/${invoice.id}/download`,
        organization: {
          name: invoice.organization.name,
          address: {
            street1: invoice.organization.address?.street1 || '',
            street2: invoice.organization.address?.street2,
            city: invoice.organization.address?.city || '',
            state: invoice.organization.address?.state || '',
            postalCode: invoice.organization.address?.postalCode || '',
            country: invoice.organization.address?.country || 'US'
          },
          phone: invoice.organization.phone,
          email: invoice.organization.email,
          website: invoice.organization.website,
          taxId: invoice.organization.taxId,
          logo: invoice.organization.logoUrl
        },
        customer: {
          name: invoice.customer.name,
          address: {
            street1: invoice.customer.billingAddress?.street1 || '',
            street2: invoice.customer.billingAddress?.street2,
            city: invoice.customer.billingAddress?.city || '',
            state: invoice.customer.billingAddress?.state || '',
            postalCode: invoice.customer.billingAddress?.postalCode || '',
            country: invoice.customer.billingAddress?.country || 'US'
          }
        },
        lineItems: invoice.lineItems?.map(item => ({
          id: item.id,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
          taxRate: item.taxRate,
          taxAmount: item.taxAmount
        })) || [],
        taxDetails: this.calculateTaxDetails(invoice),
        paymentHistory: payments.map(payment => ({
          id: payment.id,
          invoiceId: payment.invoice?.id,
          invoiceNumber: payment.invoice?.invoiceNumber,
          amount: payment.amount,
          currency: payment.currency,
          paymentDate: payment.paymentDate,
          paymentMethod: payment.paymentMethod,
          status: payment.status as PaymentStatus,
          transactionId: payment.transactionId,
          receiptUrl: `/portal/payments/${payment.id}/receipt`,
          refundable: payment.status === 'completed' && this.isRefundable(payment.paymentDate)
        })),
        notes: invoice.notes,
        terms: invoice.terms,
        pdfUrl: `/api/pdf/invoices/${invoice.id}`,
        paymentInstructions: this.generatePaymentInstructions(invoice)
      };

      return invoiceDetails;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get invoice details', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Get payment history for customer
   */
  async getPaymentHistory(
    customerId: string,
    options: {
      startDate?: Date;
      endDate?: Date;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<PaymentHistory> {
    try {
      const { startDate, endDate, limit = 50, offset = 0 } = options;

      const whereClause: any = { customer: customerId };
      if (startDate || endDate) {
        whereClause.paymentDate = {};
        if (startDate) whereClause.paymentDate.$gte = startDate;
        if (endDate) whereClause.paymentDate.$lte = endDate;
      }

      const payments = await this.em.find(Payment, whereClause, {
        orderBy: { paymentDate: 'DESC' },
        limit,
        offset,
        populate: ['invoice']
      });

      const totalCount = await this.em.count(Payment, whereClause);

      const paymentOverviews: PaymentOverview[] = payments.map(payment => ({
        id: payment.id,
        invoiceId: payment.invoice?.id,
        invoiceNumber: payment.invoice?.invoiceNumber,
        amount: payment.amount,
        currency: payment.currency,
        paymentDate: payment.paymentDate,
        paymentMethod: payment.paymentMethod,
        status: payment.status as PaymentStatus,
        transactionId: payment.transactionId,
        receiptUrl: `/portal/payments/${payment.id}/receipt`,
        refundable: payment.status === 'completed' && this.isRefundable(payment.paymentDate)
      }));

      // Calculate summary statistics
      const completedPayments = payments.filter(p => p.status === 'completed');
      const totalPaid = completedPayments.reduce((sum, p) => sum + p.amount, 0);
      const averageAmount = completedPayments.length > 0 ? totalPaid / completedPayments.length : 0;

      const paymentMethods: { [method: string]: number } = {};
      const monthlyTotals: { [month: string]: number } = {};

      completedPayments.forEach(payment => {
        // Count payment methods
        paymentMethods[payment.paymentMethod] = (paymentMethods[payment.paymentMethod] || 0) + 1;

        // Calculate monthly totals
        const monthKey = payment.paymentDate.toISOString().substring(0, 7); // YYYY-MM
        monthlyTotals[monthKey] = (monthlyTotals[monthKey] || 0) + payment.amount;
      });

      const paymentHistory: PaymentHistory = {
        payments: paymentOverviews,
        totalCount,
        summary: {
          totalPaid,
          averageAmount,
          paymentMethods,
          monthlyTotals
        }
      };

      return paymentHistory;

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get payment history', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  /**
   * Update customer profile
   */
  async updateCustomerProfile(
    customerId: string,
    updates: ProfileUpdateRequest
  ): Promise<{ success: boolean; profile?: CustomerProfile; error?: string }> {
    try {
      const customer = await this.em.findOne(Customer, { id: customerId });
      if (!customer) {
        return { success: false, error: 'Customer not found' };
      }

      // Update customer fields
      if (updates.name) customer.name = updates.name;
      if (updates.email) customer.email = updates.email;
      if (updates.phone) customer.phone = updates.phone;
      if (updates.company) customer.company = updates.company;
      if (updates.language) customer.language = updates.language;
      if (updates.timezone) customer.timezone = updates.timezone;
      if (updates.preferredCurrency) customer.currency = updates.preferredCurrency;

      // Update billing address
      if (updates.billingAddress) {
        if (!customer.billingAddress) customer.billingAddress = {} as any;
        Object.assign(customer.billingAddress, updates.billingAddress);
      }

      // Update shipping address
      if (updates.shippingAddress) {
        if (!customer.shippingAddress) customer.shippingAddress = {} as any;
        Object.assign(customer.shippingAddress, updates.shippingAddress);
      }

      customer.updatedAt = new Date();

      await this.em.persistAndFlush(customer);

      const updatedProfile = await this.getCustomerProfile(customerId);

      logger.log(LogLevel.INFO, LogCategory.API, 'Customer profile updated', undefined, undefined, {
        customerId,
        updatedFields: Object.keys(updates)
      });

      return {
        success: true,
        profile: updatedProfile
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to update customer profile', undefined, error instanceof Error ? error : undefined);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update profile'
      };
    }
  }

  /**
   * Get portal notifications for customer
   */
  async getPortalNotifications(customerId: string): Promise<PortalNotification[]> {
    try {
      // In production, this would query from a notifications table
      const notifications: PortalNotification[] = [];

      // Check for overdue invoices
      const overdueInvoices = await this.em.find(Invoice, {
        customer: customerId,
        status: 'overdue'
      });

      overdueInvoices.forEach(invoice => {
        notifications.push({
          id: `overdue_${invoice.id}`,
          type: NotificationType.INVOICE_OVERDUE,
          title: 'Overdue Invoice',
          message: `Invoice #${invoice.invoiceNumber} is overdue. Amount due: $${(invoice.total - invoice.amountPaid).toFixed(2)}`,
          priority: 'high',
          isRead: false,
          actionUrl: `/portal/invoices/${invoice.id}`,
          actionText: 'Pay Now',
          createdAt: new Date()
        });
      });

      // Check for upcoming due dates
      const upcomingInvoices = await this.em.find(Invoice, {
        customer: customerId,
        status: { $in: ['sent', 'viewed'] },
        dueDate: { $lte: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) } // Due within 7 days
      });

      upcomingInvoices.forEach(invoice => {
        notifications.push({
          id: `due_${invoice.id}`,
          type: NotificationType.INVOICE_DUE,
          title: 'Invoice Due Soon',
          message: `Invoice #${invoice.invoiceNumber} is due ${invoice.dueDate.toLocaleDateString()}`,
          priority: 'normal',
          isRead: false,
          actionUrl: `/portal/invoices/${invoice.id}`,
          actionText: 'View Invoice',
          createdAt: new Date()
        });
      });

      return notifications.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to get portal notifications', undefined, error instanceof Error ? error : undefined);
      return [];
    }
  }

  /**
   * Search invoices for customer
   */
  async searchInvoices(
    customerId: string,
    query: string,
    options: {
      status?: InvoiceStatus;
      startDate?: Date;
      endDate?: Date;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ invoices: InvoiceOverview[]; totalCount: number }> {
    try {
      const { status, startDate, endDate, limit = 20, offset = 0 } = options;

      const whereClause: any = { customer: customerId };

      if (status) {
        whereClause.status = status;
      }

      if (startDate || endDate) {
        whereClause.issueDate = {};
        if (startDate) whereClause.issueDate.$gte = startDate;
        if (endDate) whereClause.issueDate.$lte = endDate;
      }

      if (query) {
        whereClause.$or = [
          { invoiceNumber: { $like: `%${query}%` } },
          { description: { $like: `%${query}%` } }
        ];
      }

      const invoices = await this.em.find(Invoice, whereClause, {
        orderBy: { createdAt: 'DESC' },
        limit,
        offset
      });

      const totalCount = await this.em.count(Invoice, whereClause);

      const invoiceOverviews: InvoiceOverview[] = invoices.map(invoice => ({
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        issueDate: invoice.issueDate,
        dueDate: invoice.dueDate,
        total: invoice.total,
        amountPaid: invoice.amountPaid,
        amountDue: invoice.total - invoice.amountPaid,
        status: invoice.status as InvoiceStatus,
        currency: invoice.currency,
        description: invoice.description,
        canPay: invoice.status !== 'paid' && invoice.status !== 'cancelled',
        canDownload: true,
        paymentUrl: `/portal/invoices/${invoice.id}/pay`,
        downloadUrl: `/portal/invoices/${invoice.id}/download`
      }));

      return {
        invoices: invoiceOverviews,
        totalCount
      };

    } catch (error) {
      logger.log(LogLevel.ERROR, LogCategory.API, 'Failed to search invoices', undefined, error instanceof Error ? error : undefined);
      throw error;
    }
  }

  // Private helper methods
  private getQuickActions(customerId: string, summary: DashboardSummary): QuickAction[] {
    const actions: QuickAction[] = [
      {
        id: 'view_invoices',
        title: 'View All Invoices',
        description: 'Browse and manage your invoices',
        icon: 'invoice',
        url: '/portal/invoices',
        enabled: true,
        badge: summary.totalInvoices > 0 ? summary.totalInvoices.toString() : undefined
      },
      {
        id: 'payment_history',
        title: 'Payment History',
        description: 'View your payment records',
        icon: 'payment',
        url: '/portal/payments',
        enabled: true
      },
      {
        id: 'update_profile',
        title: 'Update Profile',
        description: 'Manage your account information',
        icon: 'profile',
        url: '/portal/profile',
        enabled: true
      }
    ];

    // Add conditional actions
    if (summary.overdueInvoices > 0) {
      actions.unshift({
        id: 'pay_overdue',
        title: 'Pay Overdue Invoices',
        description: 'Pay your overdue invoices now',
        icon: 'warning',
        url: '/portal/invoices?status=overdue',
        enabled: true,
        badge: summary.overdueInvoices.toString()
      });
    }

    if (summary.pendingInvoices > 0) {
      actions.push({
        id: 'pay_pending',
        title: 'Pay Pending Invoices',
        description: 'Pay your pending invoices',
        icon: 'pending',
        url: '/portal/invoices?status=pending',
        enabled: true,
        badge: summary.pendingInvoices.toString()
      });
    }

    return actions;
  }

  private calculateTaxDetails(invoice: Invoice): TaxDetail[] {
    // In production, this would calculate from actual tax data
    const taxDetails: TaxDetail[] = [];

    if (invoice.taxAmount && invoice.taxAmount > 0) {
      taxDetails.push({
        name: 'Sales Tax',
        rate: invoice.taxRate || 0,
        amount: invoice.taxAmount,
        jurisdiction: 'State'
      });
    }

    return taxDetails;
  }

  private generatePaymentInstructions(invoice: Invoice): string {
    return `
      Payment Instructions:
      
      1. Online Payment: Click "Pay Now" to pay securely online with credit card or bank transfer
      2. Bank Transfer: Wire transfer details available upon request
      3. Check Payment: Make checks payable to "${invoice.organization.name}"
      
      Payment Terms: ${invoice.terms || 'Net 30'}
      Due Date: ${invoice.dueDate.toLocaleDateString()}
      
      Questions? Contact us at ${invoice.organization.email || 'billing@company.com'}
    `.trim();
  }

  private isRefundable(paymentDate: Date): boolean {
    // Allow refunds within 30 days
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    return paymentDate >= thirtyDaysAgo;
  }
}
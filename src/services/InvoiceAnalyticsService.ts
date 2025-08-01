import { EntityManager, EntityRepository } from '@mikro-orm/core';
import { Invoice } from '../entities/Invoice';
import { Payment } from '../entities/Payment';
import { Customer } from '../entities/Customer';
import { InvoiceLineItem } from '../entities/InvoiceLineItem';

export interface InvoiceStatusSummary {
  draft: number;
  sent: number;
  viewed: number;
  paid: number;
  partiallyPaid: number;
  overdue: number;
  cancelled: number;
  total: number;
}

export interface SalesPerformanceMetrics {
  totalRevenue: number;
  averageInvoiceValue: number;
  invoiceCount: number;
  paidInvoices: number;
  paymentRate: number;
  averagePaymentTime: number;
  monthlyGrowth: number;
}

export interface CustomerPaymentBehavior {
  customerId: string;
  customerName: string;
  totalInvoices: number;
  totalRevenue: number;
  averagePaymentTime: number;
  paymentRate: number;
  overdueAmount: number;
  riskScore: 'LOW' | 'MEDIUM' | 'HIGH';
}

export interface CashFlowForecast {
  date: string;
  expectedInflow: number;
  overdueAmount: number;
  projectedInflow: number;
  cumulativeFlow: number;
}

export interface AnalyticsFilters {
  organizationId: string;
  startDate?: Date;
  endDate?: Date;
  customerId?: string;
  currency?: string;
}

export class InvoiceAnalyticsService {
  constructor(
    private em: EntityManager
  ) {}

  private get invoiceRepository(): EntityRepository<Invoice> {
    return this.em.getRepository(Invoice);
  }

  private get paymentRepository(): EntityRepository<Payment> {
    return this.em.getRepository(Payment);
  }

  private get customerRepository(): EntityRepository<Customer> {
    return this.em.getRepository(Customer);
  }

  async getInvoiceStatusSummary(filters: AnalyticsFilters): Promise<InvoiceStatusSummary> {
    const whereClause: any = { organizationId: filters.organizationId };

    if (filters.startDate) {
      whereClause.issueDate = { $gte: filters.startDate };
    }

    if (filters.endDate) {
      if (whereClause.issueDate) {
        whereClause.issueDate.$lte = filters.endDate;
      } else {
        whereClause.issueDate = { $lte: filters.endDate };
      }
    }

    if (filters.customerId) {
      whereClause.customerId = filters.customerId;
    }

    if (filters.currency) {
      whereClause.currency = filters.currency;
    }

    const invoices = await this.invoiceRepository.find(whereClause);

    const summary: InvoiceStatusSummary = {
      draft: 0,
      sent: 0,
      viewed: 0,
      paid: 0,
      partiallyPaid: 0,
      overdue: 0,
      cancelled: 0,
      total: invoices.length
    };

    const now = new Date();

    invoices.forEach(invoice => {
      switch (invoice.status) {
        case 'DRAFT':
          summary.draft++;
          break;
        case 'SENT':
          if (invoice.dueDate < now) {
            summary.overdue++;
          } else {
            summary.sent++;
          }
          break;
        case 'VIEWED':
          if (invoice.dueDate < now) {
            summary.overdue++;
          } else {
            summary.viewed++;
          }
          break;
        case 'PAID':
          summary.paid++;
          break;
        case 'PARTIALLY_PAID':
          if (invoice.dueDate < now) {
            summary.overdue++;
          } else {
            summary.partiallyPaid++;
          }
          break;
        case 'OVERDUE':
          summary.overdue++;
          break;
        case 'CANCELLED':
          summary.cancelled++;
          break;
      }
    });

    return summary;
  }

  async getSalesPerformanceMetrics(filters: AnalyticsFilters): Promise<SalesPerformanceMetrics> {
    const whereClause: any = { organizationId: filters.organizationId };

    if (filters.startDate) {
      whereClause.issueDate = { $gte: filters.startDate };
    }

    if (filters.endDate) {
      if (whereClause.issueDate) {
        whereClause.issueDate.$lte = filters.endDate;
      } else {
        whereClause.issueDate = { $lte: filters.endDate };
      }
    }

    if (filters.currency) {
      whereClause.currency = filters.currency;
    }

    const invoices = await this.invoiceRepository.find(whereClause, { populate: ['payments'] });

    const totalRevenue = invoices.reduce((sum, invoice) => {
      const paidAmount = invoice.payments
        ?.filter(p => p.status === 'COMPLETED')
        .reduce((pSum, payment) => pSum + payment.amount, 0) || 0;
      return sum + paidAmount;
    }, 0);

    const paidInvoices = invoices.filter(invoice => 
      invoice.status === 'PAID' || 
      (invoice.payments && invoice.payments.some(p => p.status === 'COMPLETED'))
    );

    const averageInvoiceValue = invoices.length > 0 ? 
      invoices.reduce((sum, inv) => sum + inv.total, 0) / invoices.length : 0;

    const paymentRate = invoices.length > 0 ? (paidInvoices.length / invoices.length) * 100 : 0;

    // Calculate average payment time
    const paymentTimes = paidInvoices
      .filter(invoice => invoice.payments && invoice.payments.length > 0)
      .map(invoice => {
        const firstPayment = invoice.payments!
          .filter(p => p.status === 'COMPLETED')
          .sort((a, b) => a.processedAt!.getTime() - b.processedAt!.getTime())[0];
        
        if (firstPayment && firstPayment.processedAt) {
          return Math.ceil((firstPayment.processedAt.getTime() - invoice.issueDate.getTime()) / (1000 * 60 * 60 * 24));
        }
        return 0;
      })
      .filter(days => days > 0);

    const averagePaymentTime = paymentTimes.length > 0 ? 
      paymentTimes.reduce((sum, days) => sum + days, 0) / paymentTimes.length : 0;

    // Calculate monthly growth (simplified - comparing with previous period)
    const monthlyGrowth = await this.calculateMonthlyGrowth(filters);

    return {
      totalRevenue,
      averageInvoiceValue,
      invoiceCount: invoices.length,
      paidInvoices: paidInvoices.length,
      paymentRate,
      averagePaymentTime,
      monthlyGrowth
    };
  }

  private async calculateMonthlyGrowth(filters: AnalyticsFilters): Promise<number> {
    if (!filters.startDate || !filters.endDate) {
      return 0;
    }

    const periodLength = filters.endDate.getTime() - filters.startDate.getTime();
    const previousStartDate = new Date(filters.startDate.getTime() - periodLength);
    const previousEndDate = new Date(filters.startDate);

    const currentPeriodMetrics = await this.getSalesPerformanceMetrics(filters);
    const previousPeriodMetrics = await this.getSalesPerformanceMetrics({
      ...filters,
      startDate: previousStartDate,
      endDate: previousEndDate
    });

    if (previousPeriodMetrics.totalRevenue === 0) {
      return currentPeriodMetrics.totalRevenue > 0 ? 100 : 0;
    }

    return ((currentPeriodMetrics.totalRevenue - previousPeriodMetrics.totalRevenue) / 
            previousPeriodMetrics.totalRevenue) * 100;
  }

  async getCustomerPaymentBehavior(filters: AnalyticsFilters): Promise<CustomerPaymentBehavior[]> {
    const whereClause: any = { organizationId: filters.organizationId };

    if (filters.startDate) {
      whereClause.issueDate = { $gte: filters.startDate };
    }

    if (filters.endDate) {
      if (whereClause.issueDate) {
        whereClause.issueDate.$lte = filters.endDate;
      } else {
        whereClause.issueDate = { $lte: filters.endDate };
      }
    }

    if (filters.customerId) {
      whereClause.customerId = filters.customerId;
    }

    const invoices = await this.invoiceRepository.find(whereClause, { populate: ['customer', 'payments'] });

    // Group invoices by customer
    const customerMap = new Map<string, Invoice[]>();
    invoices.forEach(invoice => {
      if (!customerMap.has(invoice.customerId)) {
        customerMap.set(invoice.customerId, []);
      }
      customerMap.get(invoice.customerId)!.push(invoice);
    });

    const customerBehaviors: CustomerPaymentBehavior[] = [];

    for (const [customerId, customerInvoices] of customerMap) {
      const customer = customerInvoices[0].customer;
      if (!customer) continue;

      const totalRevenue = customerInvoices.reduce((sum, inv) => sum + inv.total, 0);
      const paidInvoices = customerInvoices.filter(inv => inv.status === 'PAID');
      const paymentRate = (paidInvoices.length / customerInvoices.length) * 100;

      // Calculate average payment time
      const paymentTimes = paidInvoices
        .filter(invoice => invoice.payments && invoice.payments.length > 0)
        .map(invoice => {
          const firstPayment = invoice.payments!
            .filter(p => p.status === 'COMPLETED')
            .sort((a, b) => a.processedAt!.getTime() - b.processedAt!.getTime())[0];
          
          if (firstPayment && firstPayment.processedAt) {
            return Math.ceil((firstPayment.processedAt.getTime() - invoice.issueDate.getTime()) / (1000 * 60 * 60 * 24));
          }
          return 0;
        })
        .filter(days => days > 0);

      const averagePaymentTime = paymentTimes.length > 0 ? 
        paymentTimes.reduce((sum, days) => sum + days, 0) / paymentTimes.length : 0;

      // Calculate overdue amount
      const now = new Date();
      const overdueAmount = customerInvoices
        .filter(inv => inv.dueDate < now && inv.status !== 'PAID')
        .reduce((sum, inv) => {
          const paidAmount = inv.payments
            ?.filter(p => p.status === 'COMPLETED')
            .reduce((pSum, payment) => pSum + payment.amount, 0) || 0;
          return sum + (inv.total - paidAmount);
        }, 0);

      // Calculate risk score
      let riskScore: 'LOW' | 'MEDIUM' | 'HIGH' = 'LOW';
      if (paymentRate < 70 || averagePaymentTime > 45 || overdueAmount > totalRevenue * 0.3) {
        riskScore = 'HIGH';
      } else if (paymentRate < 85 || averagePaymentTime > 30 || overdueAmount > totalRevenue * 0.1) {
        riskScore = 'MEDIUM';
      }

      customerBehaviors.push({
        customerId,
        customerName: customer.companyName || customer.contactName,
        totalInvoices: customerInvoices.length,
        totalRevenue,
        averagePaymentTime,
        paymentRate,
        overdueAmount,
        riskScore
      });
    }

    return customerBehaviors.sort((a, b) => b.totalRevenue - a.totalRevenue);
  }

  async getCashFlowForecast(filters: AnalyticsFilters, days: number = 90): Promise<CashFlowForecast[]> {
    const startDate = filters.startDate || new Date();
    const endDate = new Date(startDate.getTime() + (days * 24 * 60 * 60 * 1000));

    const whereClause: any = {
      organizationId: filters.organizationId,
      dueDate: { $gte: startDate, $lte: endDate },
      status: { $in: ['SENT', 'VIEWED', 'PARTIALLY_PAID', 'OVERDUE'] }
    };

    if (filters.currency) {
      whereClause.currency = filters.currency;
    }

    const invoices = await this.invoiceRepository.find(whereClause, { populate: ['payments'] });

    // Group invoices by due date
    const forecastMap = new Map<string, { expectedInflow: number; overdueAmount: number }>();
    
    // Initialize forecast for each day
    for (let i = 0; i < days; i++) {
      const date = new Date(startDate.getTime() + (i * 24 * 60 * 60 * 1000));
      const dateKey = date.toISOString().split('T')[0];
      forecastMap.set(dateKey, { expectedInflow: 0, overdueAmount: 0 });
    }

    const now = new Date();

    invoices.forEach(invoice => {
      const dueDateKey = invoice.dueDate.toISOString().split('T')[0];
      const forecastData = forecastMap.get(dueDateKey);
      
      if (forecastData) {
        const paidAmount = invoice.payments
          ?.filter(p => p.status === 'COMPLETED')
          .reduce((sum, payment) => sum + payment.amount, 0) || 0;
        
        const remainingAmount = invoice.total - paidAmount;
        
        if (invoice.dueDate < now) {
          forecastData.overdueAmount += remainingAmount;
        } else {
          // Apply payment probability based on customer behavior
          const paymentProbability = this.calculatePaymentProbability(invoice);
          forecastData.expectedInflow += remainingAmount * paymentProbability;
        }
      }
    });

    // Convert to array and calculate cumulative flow
    const forecast: CashFlowForecast[] = [];
    let cumulativeFlow = 0;

    for (const [date, data] of forecastMap) {
      const projectedInflow = data.expectedInflow + (data.overdueAmount * 0.3); // 30% collection rate for overdue
      cumulativeFlow += projectedInflow;

      forecast.push({
        date,
        expectedInflow: data.expectedInflow,
        overdueAmount: data.overdueAmount,
        projectedInflow,
        cumulativeFlow
      });
    }

    return forecast.sort((a, b) => a.date.localeCompare(b.date));
  }

  private calculatePaymentProbability(invoice: Invoice): number {
    // Simplified payment probability calculation
    // In a real system, this would use ML models or historical data
    
    const daysSinceIssue = Math.ceil((new Date().getTime() - invoice.issueDate.getTime()) / (1000 * 60 * 60 * 24));
    const daysToDue = Math.ceil((invoice.dueDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
    
    let probability = 0.8; // Base probability
    
    // Adjust based on invoice age
    if (daysSinceIssue > 30) {
      probability -= 0.1;
    }
    
    // Adjust based on time to due date
    if (daysToDue < 0) {
      probability = 0.3; // Overdue invoices have lower probability
    } else if (daysToDue < 7) {
      probability += 0.1; // Higher probability near due date
    }
    
    // Adjust based on invoice status
    switch (invoice.status) {
      case 'VIEWED':
        probability += 0.1;
        break;
      case 'PARTIALLY_PAID':
        probability = 0.9;
        break;
      case 'OVERDUE':
        probability = 0.3;
        break;
    }
    
    return Math.max(0, Math.min(1, probability));
  }
}
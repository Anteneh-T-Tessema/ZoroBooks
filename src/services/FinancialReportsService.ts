import { EntityManager, EntityRepository } from '@mikro-orm/core';
import { Invoice } from '../entities/Invoice';
import { Payment } from '../entities/Payment';
import { Customer } from '../entities/Customer';
import { InvoiceLineItem } from '../entities/InvoiceLineItem';

export interface AgedReceivablesReport {
  customerId: string;
  customerName: string;
  current: number; // 0-30 days
  days31to60: number;
  days61to90: number;
  over90Days: number;
  totalOutstanding: number;
  oldestInvoiceDate: Date;
  contactInfo: {
    email: string;
    phone?: string;
  };
}

export interface SalesAnalysisReport {
  period: string;
  totalSales: number;
  totalInvoices: number;
  averageInvoiceValue: number;
  paidAmount: number;
  outstandingAmount: number;
  paymentRate: number;
  topCustomers: Array<{
    customerId: string;
    customerName: string;
    totalSales: number;
    invoiceCount: number;
  }>;
  topProducts: Array<{
    description: string;
    quantity: number;
    totalRevenue: number;
    averagePrice: number;
  }>;
}

export interface CollectionEfficiencyMetrics {
  dso: number; // Days Sales Outstanding
  averageCollectionTime: number;
  collectionRate: number;
  agingTrends: Array<{
    period: string;
    current: number;
    days31to60: number;
    days61to90: number;
    over90Days: number;
  }>;
  collectionPerformance: Array<{
    month: string;
    invoicesIssued: number;
    invoicesCollected: number;
    averageDaysToCollect: number;
    collectionRate: number;
  }>;
}

export interface CustomReportFilters {
  organizationId: string;
  startDate?: Date;
  endDate?: Date;
  customerId?: string;
  currency?: string;
  status?: string[];
  groupBy?: 'customer' | 'product' | 'month' | 'quarter' | 'year';
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  limit?: number;
}

export interface ExportOptions {
  format: 'PDF' | 'EXCEL' | 'CSV';
  includeCharts?: boolean;
  template?: string;
}

export class FinancialReportsService {
  constructor(private em: EntityManager) {}

  private get invoiceRepository(): EntityRepository<Invoice> {
    return this.em.getRepository(Invoice);
  }

  private get paymentRepository(): EntityRepository<Payment> {
    return this.em.getRepository(Payment);
  }

  private get customerRepository(): EntityRepository<Customer> {
    return this.em.getRepository(Customer);
  }

  private get lineItemRepository(): EntityRepository<InvoiceLineItem> {
    return this.em.getRepository(InvoiceLineItem);
  }

  async generateAgedReceivablesReport(filters: CustomReportFilters): Promise<AgedReceivablesReport[]> {
    const whereClause: any = {
      organizationId: filters.organizationId,
      status: { $in: ['SENT', 'VIEWED', 'PARTIALLY_PAID', 'OVERDUE'] }
    };

    if (filters.customerId) {
      whereClause.customerId = filters.customerId;
    }

    if (filters.currency) {
      whereClause.currency = filters.currency;
    }

    const invoices = await this.invoiceRepository.find(whereClause, {
      populate: ['customer', 'payments']
    });

    // Group invoices by customer
    const customerMap = new Map<string, Invoice[]>();
    invoices.forEach(invoice => {
      if (!customerMap.has(invoice.customerId)) {
        customerMap.set(invoice.customerId, []);
      }
      customerMap.get(invoice.customerId)!.push(invoice);
    });

    const agedReceivables: AgedReceivablesReport[] = [];
    const now = new Date();

    for (const [customerId, customerInvoices] of customerMap) {
      const customer = customerInvoices[0].customer;
      if (!customer) continue;

      let current = 0;
      let days31to60 = 0;
      let days61to90 = 0;
      let over90Days = 0;
      let oldestInvoiceDate = new Date();

      customerInvoices.forEach(invoice => {
        const paidAmount = invoice.payments
          ?.filter(p => p.status === 'COMPLETED')
          .reduce((sum, payment) => sum + payment.amount, 0) || 0;
        
        const outstandingAmount = invoice.total - paidAmount;
        
        if (outstandingAmount > 0) {
          const daysPastDue = Math.ceil((now.getTime() - invoice.dueDate.getTime()) / (1000 * 60 * 60 * 24));
          
          if (daysPastDue <= 0) {
            current += outstandingAmount;
          } else if (daysPastDue <= 30) {
            current += outstandingAmount;
          } else if (daysPastDue <= 60) {
            days31to60 += outstandingAmount;
          } else if (daysPastDue <= 90) {
            days61to90 += outstandingAmount;
          } else {
            over90Days += outstandingAmount;
          }

          if (invoice.issueDate < oldestInvoiceDate) {
            oldestInvoiceDate = invoice.issueDate;
          }
        }
      });

      const totalOutstanding = current + days31to60 + days61to90 + over90Days;

      if (totalOutstanding > 0) {
        agedReceivables.push({
          customerId,
          customerName: customer.companyName || customer.contactName,
          current,
          days31to60,
          days61to90,
          over90Days,
          totalOutstanding,
          oldestInvoiceDate,
          contactInfo: {
            email: customer.email,
            phone: customer.phone
          }
        });
      }
    }

    return agedReceivables.sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  }

  async generateSalesAnalysisReport(filters: CustomReportFilters): Promise<SalesAnalysisReport> {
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

    if (filters.status) {
      whereClause.status = { $in: filters.status };
    }

    const invoices = await this.invoiceRepository.find(whereClause, {
      populate: ['customer', 'payments', 'lineItems']
    });

    const totalSales = invoices.reduce((sum, inv) => sum + inv.total, 0);
    const totalInvoices = invoices.length;
    const averageInvoiceValue = totalInvoices > 0 ? totalSales / totalInvoices : 0;

    const paidAmount = invoices.reduce((sum, invoice) => {
      const paid = invoice.payments
        ?.filter(p => p.status === 'COMPLETED')
        .reduce((pSum, payment) => pSum + payment.amount, 0) || 0;
      return sum + paid;
    }, 0);

    const outstandingAmount = totalSales - paidAmount;
    const paymentRate = totalSales > 0 ? (paidAmount / totalSales) * 100 : 0;

    // Top customers analysis
    const customerSales = new Map<string, { name: string; sales: number; count: number }>();
    invoices.forEach(invoice => {
      const customer = invoice.customer;
      if (customer) {
        const key = invoice.customerId;
        if (!customerSales.has(key)) {
          customerSales.set(key, {
            name: customer.companyName || customer.contactName,
            sales: 0,
            count: 0
          });
        }
        const customerData = customerSales.get(key)!;
        customerData.sales += invoice.total;
        customerData.count += 1;
      }
    });

    const topCustomers = Array.from(customerSales.entries())
      .map(([customerId, data]) => ({
        customerId,
        customerName: data.name,
        totalSales: data.sales,
        invoiceCount: data.count
      }))
      .sort((a, b) => b.totalSales - a.totalSales)
      .slice(0, 10);

    // Top products analysis
    const productSales = new Map<string, { quantity: number; revenue: number; prices: number[] }>();
    invoices.forEach(invoice => {
      invoice.lineItems?.forEach(item => {
        if (!productSales.has(item.description)) {
          productSales.set(item.description, { quantity: 0, revenue: 0, prices: [] });
        }
        const productData = productSales.get(item.description)!;
        productData.quantity += item.quantity;
        productData.revenue += item.total;
        productData.prices.push(item.unitPrice);
      });
    });

    const topProducts = Array.from(productSales.entries())
      .map(([description, data]) => ({
        description,
        quantity: data.quantity,
        totalRevenue: data.revenue,
        averagePrice: data.prices.reduce((sum, price) => sum + price, 0) / data.prices.length
      }))
      .sort((a, b) => b.totalRevenue - a.totalRevenue)
      .slice(0, 10);

    const period = this.formatPeriod(filters.startDate, filters.endDate);

    return {
      period,
      totalSales,
      totalInvoices,
      averageInvoiceValue,
      paidAmount,
      outstandingAmount,
      paymentRate,
      topCustomers,
      topProducts
    };
  }

  async generateCollectionEfficiencyMetrics(filters: CustomReportFilters): Promise<CollectionEfficiencyMetrics> {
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

    const invoices = await this.invoiceRepository.find(whereClause, {
      populate: ['payments']
    });

    // Calculate DSO (Days Sales Outstanding)
    const totalSales = invoices.reduce((sum, inv) => sum + inv.total, 0);
    const totalReceivables = invoices
      .filter(inv => inv.status !== 'PAID')
      .reduce((sum, inv) => {
        const paidAmount = inv.payments
          ?.filter(p => p.status === 'COMPLETED')
          .reduce((pSum, payment) => pSum + payment.amount, 0) || 0;
        return sum + (inv.total - paidAmount);
      }, 0);

    const daysInPeriod = filters.startDate && filters.endDate ? 
      Math.ceil((filters.endDate.getTime() - filters.startDate.getTime()) / (1000 * 60 * 60 * 24)) : 365;
    
    const dso = totalSales > 0 ? (totalReceivables * daysInPeriod) / totalSales : 0;

    // Calculate average collection time
    const paidInvoices = invoices.filter(inv => 
      inv.payments && inv.payments.some(p => p.status === 'COMPLETED')
    );

    const collectionTimes = paidInvoices.map(invoice => {
      const firstPayment = invoice.payments!
        .filter(p => p.status === 'COMPLETED')
        .sort((a, b) => a.processedAt!.getTime() - b.processedAt!.getTime())[0];
      
      if (firstPayment && firstPayment.processedAt) {
        return Math.ceil((firstPayment.processedAt.getTime() - invoice.issueDate.getTime()) / (1000 * 60 * 60 * 24));
      }
      return 0;
    }).filter(days => days > 0);

    const averageCollectionTime = collectionTimes.length > 0 ? 
      collectionTimes.reduce((sum, days) => sum + days, 0) / collectionTimes.length : 0;

    const collectionRate = invoices.length > 0 ? (paidInvoices.length / invoices.length) * 100 : 0;

    // Generate aging trends (last 6 months)
    const agingTrends = await this.generateAgingTrends(filters);

    // Generate collection performance (monthly breakdown)
    const collectionPerformance = await this.generateCollectionPerformance(filters);

    return {
      dso,
      averageCollectionTime,
      collectionRate,
      agingTrends,
      collectionPerformance
    };
  }

  private async generateAgingTrends(filters: CustomReportFilters): Promise<Array<{
    period: string;
    current: number;
    days31to60: number;
    days61to90: number;
    over90Days: number;
  }>> {
    const trends = [];
    const now = new Date();

    for (let i = 5; i >= 0; i--) {
      const periodEnd = new Date(now.getFullYear(), now.getMonth() - i, 0);
      const periodStart = new Date(now.getFullYear(), now.getMonth() - i - 1, 1);

      const periodFilters = {
        ...filters,
        startDate: periodStart,
        endDate: periodEnd
      };

      const agedReceivables = await this.generateAgedReceivablesReport(periodFilters);
      
      const totals = agedReceivables.reduce((acc, customer) => ({
        current: acc.current + customer.current,
        days31to60: acc.days31to60 + customer.days31to60,
        days61to90: acc.days61to90 + customer.days61to90,
        over90Days: acc.over90Days + customer.over90Days
      }), { current: 0, days31to60: 0, days61to90: 0, over90Days: 0 });

      trends.push({
        period: periodEnd.toLocaleDateString('en-US', { year: 'numeric', month: 'short' }),
        ...totals
      });
    }

    return trends;
  }

  private async generateCollectionPerformance(filters: CustomReportFilters): Promise<Array<{
    month: string;
    invoicesIssued: number;
    invoicesCollected: number;
    averageDaysToCollect: number;
    collectionRate: number;
  }>> {
    const performance = [];
    const now = new Date();

    for (let i = 11; i >= 0; i--) {
      const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);

      const monthFilters = {
        ...filters,
        startDate: monthStart,
        endDate: monthEnd
      };

      const monthInvoices = await this.invoiceRepository.find({
        organizationId: filters.organizationId,
        issueDate: { $gte: monthStart, $lte: monthEnd }
      }, { populate: ['payments'] });

      const invoicesIssued = monthInvoices.length;
      const invoicesCollected = monthInvoices.filter(inv => 
        inv.payments && inv.payments.some(p => p.status === 'COMPLETED')
      ).length;

      const collectionTimes = monthInvoices
        .filter(inv => inv.payments && inv.payments.some(p => p.status === 'COMPLETED'))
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

      const averageDaysToCollect = collectionTimes.length > 0 ? 
        collectionTimes.reduce((sum, days) => sum + days, 0) / collectionTimes.length : 0;

      const collectionRate = invoicesIssued > 0 ? (invoicesCollected / invoicesIssued) * 100 : 0;

      performance.push({
        month: monthStart.toLocaleDateString('en-US', { year: 'numeric', month: 'short' }),
        invoicesIssued,
        invoicesCollected,
        averageDaysToCollect,
        collectionRate
      });
    }

    return performance;
  }

  async generateCustomReport(filters: CustomReportFilters): Promise<any> {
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

    if (filters.status) {
      whereClause.status = { $in: filters.status };
    }

    const invoices = await this.invoiceRepository.find(whereClause, {
      populate: ['customer', 'payments', 'lineItems'],
      limit: filters.limit || 1000,
      orderBy: filters.sortBy ? { [filters.sortBy]: filters.sortOrder || 'DESC' } : { issueDate: 'DESC' }
    });

    // Group data based on groupBy parameter
    if (filters.groupBy) {
      return this.groupReportData(invoices, filters.groupBy);
    }

    // Return raw data with calculations
    return invoices.map(invoice => ({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customer?.companyName || invoice.customer?.contactName,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      status: invoice.status,
      subtotal: invoice.subtotal,
      taxAmount: invoice.taxAmount,
      total: invoice.total,
      currency: invoice.currency,
      paidAmount: invoice.payments
        ?.filter(p => p.status === 'COMPLETED')
        .reduce((sum, payment) => sum + payment.amount, 0) || 0,
      outstandingAmount: invoice.total - (invoice.payments
        ?.filter(p => p.status === 'COMPLETED')
        .reduce((sum, payment) => sum + payment.amount, 0) || 0),
      daysPastDue: Math.max(0, Math.ceil((new Date().getTime() - invoice.dueDate.getTime()) / (1000 * 60 * 60 * 24))),
      lineItemCount: invoice.lineItems?.length || 0
    }));
  }

  private groupReportData(invoices: Invoice[], groupBy: string): any {
    const grouped = new Map();

    invoices.forEach(invoice => {
      let key: string;
      
      switch (groupBy) {
        case 'customer':
          key = invoice.customer?.companyName || invoice.customer?.contactName || 'Unknown';
          break;
        case 'month':
          key = invoice.issueDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long' });
          break;
        case 'quarter':
          const quarter = Math.ceil((invoice.issueDate.getMonth() + 1) / 3);
          key = `Q${quarter} ${invoice.issueDate.getFullYear()}`;
          break;
        case 'year':
          key = invoice.issueDate.getFullYear().toString();
          break;
        default:
          key = 'All';
      }

      if (!grouped.has(key)) {
        grouped.set(key, {
          group: key,
          invoiceCount: 0,
          totalAmount: 0,
          paidAmount: 0,
          outstandingAmount: 0,
          invoices: []
        });
      }

      const group = grouped.get(key);
      const paidAmount = invoice.payments
        ?.filter(p => p.status === 'COMPLETED')
        .reduce((sum, payment) => sum + payment.amount, 0) || 0;

      group.invoiceCount += 1;
      group.totalAmount += invoice.total;
      group.paidAmount += paidAmount;
      group.outstandingAmount += (invoice.total - paidAmount);
      group.invoices.push({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        issueDate: invoice.issueDate,
        total: invoice.total,
        status: invoice.status
      });
    });

    return Array.from(grouped.values()).sort((a, b) => b.totalAmount - a.totalAmount);
  }

  private formatPeriod(startDate?: Date, endDate?: Date): string {
    if (!startDate && !endDate) {
      return 'All Time';
    }
    
    if (startDate && endDate) {
      return `${startDate.toLocaleDateString()} - ${endDate.toLocaleDateString()}`;
    }
    
    if (startDate) {
      return `From ${startDate.toLocaleDateString()}`;
    }
    
    return `Until ${endDate!.toLocaleDateString()}`;
  }

  async exportReport(reportData: any, options: ExportOptions): Promise<Buffer> {
    switch (options.format) {
      case 'CSV':
        return this.exportToCSV(reportData);
      case 'EXCEL':
        return this.exportToExcel(reportData);
      case 'PDF':
        return this.exportToPDF(reportData, options);
      default:
        throw new Error(`Unsupported export format: ${options.format}`);
    }
  }

  private async exportToCSV(data: any): Promise<Buffer> {
    // Simple CSV export implementation
    if (Array.isArray(data)) {
      if (data.length === 0) {
        return Buffer.from('No data available');
      }

      const headers = Object.keys(data[0]).join(',');
      const rows = data.map(row => 
        Object.values(row).map(value => 
          typeof value === 'string' && value.includes(',') ? `"${value}"` : value
        ).join(',')
      );

      const csv = [headers, ...rows].join('\n');
      return Buffer.from(csv);
    }

    // For non-array data, convert to key-value pairs
    const entries = Object.entries(data);
    const csv = entries.map(([key, value]) => `${key},${value}`).join('\n');
    return Buffer.from(csv);
  }

  private async exportToExcel(data: any): Promise<Buffer> {
    // Placeholder for Excel export - would use a library like xlsx
    // For now, return CSV format
    return this.exportToCSV(data);
  }

  private async exportToPDF(data: any, options: ExportOptions): Promise<Buffer> {
    // Placeholder for PDF export - would use a library like puppeteer or pdfkit
    // For now, return a simple text representation
    const text = JSON.stringify(data, null, 2);
    return Buffer.from(text);
  }
}
import { EntityManager, FilterQuery, FindOptions, wrap } from '@mikro-orm/core';
import { Invoice, InvoiceStatus } from '../models/Invoice';
import { InvoiceLineItem } from '../models/InvoiceLineItem';
import { Customer } from '../models/Customer';
import { Organization } from '../models/Organization';
import { InvoiceTemplate } from '../models/InvoiceTemplate';
import { v4 as uuidv4 } from 'uuid';

export interface CreateInvoiceData {
  organizationId: string;
  customerId: string;
  templateId?: string;
  issueDate: Date;
  dueDate: Date;
  paymentTerms?: string;
  currency?: string;
  exchangeRate?: number;
  notes?: string;
  internalNotes?: string;
  lineItems: CreateInvoiceLineItemData[];
}

export interface CreateInvoiceLineItemData {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  accountId?: string;
}

export interface UpdateInvoiceData extends Partial<CreateInvoiceData> {
  id: string;
  status?: InvoiceStatus;
}

export interface InvoiceSearchFilters {
  organizationId: string;
  customerId?: string;
  status?: InvoiceStatus | InvoiceStatus[];
  invoiceNumber?: string;
  issueDateFrom?: Date;
  issueDateTo?: Date;
  dueDateFrom?: Date;
  dueDateTo?: Date;
  totalMin?: number;
  totalMax?: number;
  currency?: string;
  overdue?: boolean;
  search?: string; // Search across invoice number, customer name, notes
}

export interface PaginationOptions {
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface InvoiceNumberConfig {
  prefix?: string;
  suffix?: string;
  length: number;
  includeYear?: boolean;
  includeMonth?: boolean;
  separator?: string;
}

export class InvoiceService {
  constructor(private em: EntityManager) {}

  /**
   * Create a new invoice with line items and automatic calculations
   */
  async createInvoice(data: CreateInvoiceData): Promise<Invoice> {
    // Validate input data
    const validationErrors = this.validateInvoiceData(data);
    if (validationErrors.length > 0) {
      throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
    }

    // Check if organization exists
    const organization = await this.em.findOne(Organization, { id: data.organizationId });
    if (!organization) {
      throw new Error('Organization not found');
    }

    // Check if customer exists and belongs to organization
    const customer = await this.em.findOne(Customer, { 
      id: data.customerId,
      organization: data.organizationId 
    });
    if (!customer) {
      throw new Error('Customer not found or does not belong to the organization');
    }

    // Check template if provided
    let template: InvoiceTemplate | undefined;
    if (data.templateId) {
      const foundTemplate = await this.em.findOne(InvoiceTemplate, { 
        id: data.templateId,
        organization: data.organizationId 
      });
      if (!foundTemplate) {
        throw new Error('Invoice template not found or does not belong to the organization');
      }
      template = foundTemplate;
    }

    // Generate unique invoice number
    const invoiceNumber = await this.generateInvoiceNumber(data.organizationId);

    // Create invoice entity
    const invoice = this.em.create(Invoice, {
      id: uuidv4(),
      invoiceNumber,
      customer,
      organization,
      template,
      status: InvoiceStatus.DRAFT,
      issueDate: data.issueDate,
      dueDate: data.dueDate,
      paymentTerms: data.paymentTerms || customer.paymentTerms || 'Net 30',
      currency: data.currency || customer.currency || 'USD',
      exchangeRate: data.exchangeRate,
      notes: data.notes,
      internalNotes: data.internalNotes,
      subtotal: 0,
      taxAmount: 0,
      total: 0,
      createdAt: new Date(),
      updatedAt: new Date()
    });

    // Create line items
    for (const lineItemData of data.lineItems) {
      const lineItem = this.em.create(InvoiceLineItem, {
        id: uuidv4(),
        invoice,
        description: lineItemData.description,
        quantity: lineItemData.quantity,
        unitPrice: lineItemData.unitPrice,
        taxRate: lineItemData.taxRate || 0,
        total: 0, // Will be calculated
        createdAt: new Date()
      });

      // Calculate line item total
      lineItem.calculateTotal();
      invoice.lineItems.add(lineItem);
    }

    // Calculate invoice totals
    await invoice.calculateTotals();

    await this.em.persistAndFlush(invoice);
    return invoice;
  }

  /**
   * Get invoice by ID with optional population
   */
  async getInvoiceById(id: string, populate?: string[]): Promise<Invoice | null> {
    const defaultPopulate = ['customer', 'organization', 'lineItems', 'payments', 'template'] as any;
    const options: FindOptions<Invoice> = {
      populate: defaultPopulate
    };
    
    if (populate && populate.length > 0) {
      options.populate = [...defaultPopulate, ...populate] as any;
    }

    return await this.em.findOne(Invoice, { id }, options);
  }

  /**
   * Get invoice by invoice number within organization
   */
  async getInvoiceByNumber(organizationId: string, invoiceNumber: string): Promise<Invoice | null> {
    return await this.em.findOne(Invoice, {
      organization: organizationId,
      invoiceNumber
    }, {
      populate: ['customer', 'organization', 'lineItems', 'payments', 'template']
    });
  }

  /**
   * Update invoice with validation and recalculation
   */
  async updateInvoice(data: UpdateInvoiceData): Promise<Invoice> {
    const invoice = await this.em.findOne(Invoice, { id: data.id }, {
      populate: ['customer', 'organization', 'lineItems', 'payments']
    });
    
    if (!invoice) {
      throw new Error('Invoice not found');
    }

    // Check if invoice can be updated based on status
    if (!this.canUpdateInvoice(invoice)) {
      throw new Error(`Invoice cannot be updated in ${invoice.status} status`);
    }

    // Validate update data
    const validationErrors = this.validateInvoiceData(data, true);
    if (validationErrors.length > 0) {
      throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
    }

    // Update basic properties
    const { id, lineItems, organizationId, customerId, templateId, ...updateData } = data;
    
    // Handle template update separately if provided
    if (templateId) {
      const template = await this.em.findOne(InvoiceTemplate, { 
        id: templateId,
        organization: invoice.organization.id 
      });
      if (template) {
        invoice.template = template;
      }
    }
    
    wrap(invoice).assign({
      ...updateData,
      updatedAt: new Date()
    });

    // Update line items if provided
    if (lineItems && lineItems.length > 0) {
      // Remove existing line items
      invoice.lineItems.removeAll();

      // Add new line items
      for (const lineItemData of lineItems) {
        const lineItem = this.em.create(InvoiceLineItem, {
          id: uuidv4(),
          invoice,
          description: lineItemData.description,
          quantity: lineItemData.quantity,
          unitPrice: lineItemData.unitPrice,
          taxRate: lineItemData.taxRate || 0,
          total: 0,
          createdAt: new Date()
        });

        lineItem.calculateTotal();
        invoice.lineItems.add(lineItem);
      }

      // Recalculate totals
      await invoice.calculateTotals();
    }

    await this.em.persistAndFlush(invoice);
    return invoice;
  }

  /**
   * Delete invoice (only if in DRAFT status and no payments)
   */
  async deleteInvoice(id: string): Promise<void> {
    const invoice = await this.em.findOne(Invoice, { id }, {
      populate: ['payments']
    });
    
    if (!invoice) {
      throw new Error('Invoice not found');
    }

    // Check if invoice can be deleted
    if (invoice.status !== InvoiceStatus.DRAFT) {
      throw new Error('Only draft invoices can be deleted');
    }

    if (invoice.payments.length > 0) {
      throw new Error('Cannot delete invoice with payments');
    }

    await this.em.removeAndFlush(invoice);
  }

  /**
   * Search and filter invoices with pagination
   */
  async searchInvoices(
    filters: InvoiceSearchFilters,
    pagination: PaginationOptions = {}
  ): Promise<PaginatedResult<Invoice>> {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'DESC'
    } = pagination;

    const offset = (page - 1) * limit;

    // Build filter query
    const where: FilterQuery<Invoice> = {
      organization: filters.organizationId
    };

    if (filters.customerId) {
      where.customer = filters.customerId;
    }

    if (filters.status) {
      if (Array.isArray(filters.status)) {
        where.status = { $in: filters.status };
      } else {
        where.status = filters.status;
      }
    }

    if (filters.invoiceNumber) {
      where.invoiceNumber = { $ilike: `%${filters.invoiceNumber}%` };
    }

    if (filters.issueDateFrom || filters.issueDateTo) {
      where.issueDate = {};
      if (filters.issueDateFrom) {
        where.issueDate.$gte = filters.issueDateFrom;
      }
      if (filters.issueDateTo) {
        where.issueDate.$lte = filters.issueDateTo;
      }
    }

    if (filters.dueDateFrom || filters.dueDateTo) {
      where.dueDate = {};
      if (filters.dueDateFrom) {
        where.dueDate.$gte = filters.dueDateFrom;
      }
      if (filters.dueDateTo) {
        where.dueDate.$lte = filters.dueDateTo;
      }
    }

    if (filters.totalMin !== undefined || filters.totalMax !== undefined) {
      where.total = {};
      if (filters.totalMin !== undefined) {
        where.total.$gte = filters.totalMin;
      }
      if (filters.totalMax !== undefined) {
        where.total.$lte = filters.totalMax;
      }
    }

    if (filters.currency) {
      where.currency = filters.currency;
    }

    if (filters.overdue) {
      where.dueDate = { $lt: new Date() };
      where.status = { $in: [InvoiceStatus.SENT, InvoiceStatus.VIEWED, InvoiceStatus.PARTIALLY_PAID] };
    }

    // Text search across multiple fields
    if (filters.search) {
      where.$or = [
        { invoiceNumber: { $ilike: `%${filters.search}%` } },
        { notes: { $ilike: `%${filters.search}%` } }
      ];
    }

    // Execute query with pagination
    const [invoices, total] = await this.em.findAndCount(Invoice, where, {
      limit,
      offset,
      orderBy: { [sortBy]: sortOrder.toLowerCase() as 'asc' | 'desc' },
      populate: ['customer', 'organization', 'lineItems', 'payments']
    });

    return {
      data: invoices,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * Update invoice status with business logic validation
   */
  async updateInvoiceStatus(id: string, newStatus: InvoiceStatus): Promise<Invoice> {
    const invoice = await this.em.findOne(Invoice, { id }, {
      populate: ['payments']
    });
    
    if (!invoice) {
      throw new Error('Invoice not found');
    }

    // Validate status transition
    if (!this.isValidStatusTransition(invoice.status, newStatus)) {
      throw new Error(`Invalid status transition from ${invoice.status} to ${newStatus}`);
    }

    // Update status and related fields
    invoice.status = newStatus;
    
    if (newStatus === InvoiceStatus.SENT && !invoice.sentAt) {
      invoice.sentAt = new Date();
    }
    
    if (newStatus === InvoiceStatus.VIEWED && !invoice.viewedAt) {
      invoice.viewedAt = new Date();
    }

    invoice.updatedAt = new Date();

    await this.em.persistAndFlush(invoice);
    return invoice;
  }

  /**
   * Send invoice (update status to SENT)
   */
  async sendInvoice(id: string): Promise<Invoice> {
    return await this.updateInvoiceStatus(id, InvoiceStatus.SENT);
  }

  /**
   * Mark invoice as viewed
   */
  async markInvoiceAsViewed(id: string): Promise<Invoice> {
    const invoice = await this.em.findOne(Invoice, { id });
    if (!invoice) {
      throw new Error('Invoice not found');
    }

    if (invoice.status === InvoiceStatus.SENT && !invoice.viewedAt) {
      invoice.status = InvoiceStatus.VIEWED;
      invoice.viewedAt = new Date();
      invoice.updatedAt = new Date();
      await this.em.persistAndFlush(invoice);
    }

    return invoice;
  }

  /**
   * Cancel invoice
   */
  async cancelInvoice(id: string, reason?: string): Promise<Invoice> {
    const invoice = await this.em.findOne(Invoice, { id }, {
      populate: ['payments']
    });
    
    if (!invoice) {
      throw new Error('Invoice not found');
    }

    if (!await invoice.canBeCancelled()) {
      throw new Error('Invoice cannot be cancelled - it has payments or is already paid');
    }

    invoice.status = InvoiceStatus.CANCELLED;
    if (reason) {
      invoice.internalNotes = (invoice.internalNotes || '') + `\nCancelled: ${reason}`;
    }
    invoice.updatedAt = new Date();

    await this.em.persistAndFlush(invoice);
    return invoice;
  }

  /**
   * Duplicate invoice (create a copy with DRAFT status)
   */
  async duplicateInvoice(id: string, newIssueDate?: Date, newDueDate?: Date): Promise<Invoice> {
    const originalInvoice = await this.em.findOne(Invoice, { id }, {
      populate: ['customer', 'organization', 'lineItems', 'template']
    });
    
    if (!originalInvoice) {
      throw new Error('Invoice not found');
    }

    const issueDate = newIssueDate || new Date();
    const dueDate = newDueDate || new Date(issueDate.getTime() + 30 * 24 * 60 * 60 * 1000); // 30 days from issue

    // Create new invoice
    const duplicateData: CreateInvoiceData = {
      organizationId: originalInvoice.organization.id,
      customerId: originalInvoice.customer.id,
      templateId: originalInvoice.template?.id,
      issueDate,
      dueDate,
      paymentTerms: originalInvoice.paymentTerms,
      currency: originalInvoice.currency,
      exchangeRate: originalInvoice.exchangeRate,
      notes: originalInvoice.notes,
      internalNotes: `Duplicated from invoice ${originalInvoice.invoiceNumber}`,
      lineItems: originalInvoice.lineItems.getItems().map(item => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        taxRate: item.taxRate,
        accountId: item.account?.id
      }))
    };

    return await this.createInvoice(duplicateData);
  }

  /**
   * Get invoice statistics for organization
   */
  async getInvoiceStatistics(organizationId: string): Promise<{
    totalInvoices: number;
    draftInvoices: number;
    sentInvoices: number;
    paidInvoices: number;
    overdueInvoices: number;
    totalValue: number;
    paidValue: number;
    outstandingValue: number;
    averageInvoiceValue: number;
    averagePaymentDays: number;
  }> {
    const totalInvoices = await this.em.count(Invoice, { organization: organizationId });
    
    const draftInvoices = await this.em.count(Invoice, {
      organization: organizationId,
      status: InvoiceStatus.DRAFT
    });

    const sentInvoices = await this.em.count(Invoice, {
      organization: organizationId,
      status: { $in: [InvoiceStatus.SENT, InvoiceStatus.VIEWED] }
    });

    const paidInvoices = await this.em.count(Invoice, {
      organization: organizationId,
      status: InvoiceStatus.PAID
    });

    const overdueInvoices = await this.em.count(Invoice, {
      organization: organizationId,
      status: { $in: [InvoiceStatus.SENT, InvoiceStatus.VIEWED, InvoiceStatus.PARTIALLY_PAID] },
      dueDate: { $lt: new Date() }
    });

    // Calculate financial statistics
    const allInvoices = await this.em.find(Invoice, { organization: organizationId }, {
      populate: ['payments']
    });

    const totalValue = allInvoices.reduce((sum, inv) => sum + inv.total, 0);
    const paidValue = allInvoices
      .filter(inv => inv.status === InvoiceStatus.PAID)
      .reduce((sum, inv) => sum + inv.total, 0);
    const outstandingValue = totalValue - paidValue;
    const averageInvoiceValue = totalInvoices > 0 ? totalValue / totalInvoices : 0;

    // Calculate average payment days
    const paidInvoicesWithDates = allInvoices.filter(inv => 
      inv.status === InvoiceStatus.PAID && inv.paidAt && inv.issueDate
    );
    const averagePaymentDays = paidInvoicesWithDates.length > 0
      ? paidInvoicesWithDates.reduce((sum, inv) => {
          const daysDiff = Math.floor((inv.paidAt!.getTime() - inv.issueDate.getTime()) / (1000 * 60 * 60 * 24));
          return sum + daysDiff;
        }, 0) / paidInvoicesWithDates.length
      : 0;

    return {
      totalInvoices,
      draftInvoices,
      sentInvoices,
      paidInvoices,
      overdueInvoices,
      totalValue,
      paidValue,
      outstandingValue,
      averageInvoiceValue,
      averagePaymentDays
    };
  }

  /**
   * Generate unique invoice number for organization
   */
  private async generateInvoiceNumber(
    organizationId: string, 
    config?: InvoiceNumberConfig
  ): Promise<string> {
    const defaultConfig: InvoiceNumberConfig = {
      prefix: 'INV',
      length: 4,
      includeYear: true,
      includeMonth: false,
      separator: '-'
    };

    const finalConfig = { ...defaultConfig, ...config };
    
    // Get the highest invoice number for this organization
    const lastInvoice = await this.em.findOne(Invoice, 
      { organization: organizationId },
      { 
        orderBy: { invoiceNumber: 'DESC' },
        fields: ['invoiceNumber']
      }
    );

    let nextNumber = 1;
    if (lastInvoice && lastInvoice.invoiceNumber) {
      // Extract number from invoice number
      const match = lastInvoice.invoiceNumber.match(/(\d+)$/);
      if (match) {
        nextNumber = parseInt(match[1]) + 1;
      }
    }

    // Build invoice number
    let invoiceNumber = finalConfig.prefix || '';
    
    if (finalConfig.includeYear) {
      const year = new Date().getFullYear();
      invoiceNumber += (invoiceNumber ? (finalConfig.separator || '') : '') + year;
    }
    
    if (finalConfig.includeMonth) {
      const month = (new Date().getMonth() + 1).toString().padStart(2, '0');
      invoiceNumber += (invoiceNumber ? (finalConfig.separator || '') : '') + month;
    }
    
    const paddedNumber = nextNumber.toString().padStart(finalConfig.length, '0');
    invoiceNumber += (invoiceNumber ? (finalConfig.separator || '') : '') + paddedNumber;

    return invoiceNumber;
  }

  /**
   * Check if invoice can be updated based on current status
   */
  private canUpdateInvoice(invoice: Invoice): boolean {
    // Can't update cancelled or paid invoices
    if (invoice.status === InvoiceStatus.CANCELLED || invoice.status === InvoiceStatus.PAID) {
      return false;
    }
    
    // Can't update if there are completed payments
    const hasCompletedPayments = invoice.payments.getItems().some(p => p.status === 'COMPLETED');
    if (hasCompletedPayments) {
      return false;
    }
    
    return true;
  }

  /**
   * Validate status transition
   */
  private isValidStatusTransition(currentStatus: InvoiceStatus, newStatus: InvoiceStatus): boolean {
    const validTransitions: Record<InvoiceStatus, InvoiceStatus[]> = {
      [InvoiceStatus.DRAFT]: [InvoiceStatus.SENT, InvoiceStatus.CANCELLED],
      [InvoiceStatus.SENT]: [InvoiceStatus.VIEWED, InvoiceStatus.PAID, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE, InvoiceStatus.CANCELLED],
      [InvoiceStatus.VIEWED]: [InvoiceStatus.PAID, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE, InvoiceStatus.CANCELLED],
      [InvoiceStatus.PARTIALLY_PAID]: [InvoiceStatus.PAID, InvoiceStatus.OVERDUE],
      [InvoiceStatus.OVERDUE]: [InvoiceStatus.PAID, InvoiceStatus.PARTIALLY_PAID],
      [InvoiceStatus.PAID]: [], // No transitions from paid
      [InvoiceStatus.CANCELLED]: [] // No transitions from cancelled
    };

    return validTransitions[currentStatus]?.includes(newStatus) || false;
  }

  /**
   * Validate invoice data
   */
  private validateInvoiceData(data: CreateInvoiceData | UpdateInvoiceData, isUpdate = false): string[] {
    const errors: string[] = [];

    // Required fields for creation
    if (!isUpdate) {
      if (!data.organizationId) {
        errors.push('Organization ID is required');
      }
      if (!data.customerId) {
        errors.push('Customer ID is required');
      }
      if (!data.issueDate) {
        errors.push('Issue date is required');
      }
      if (!data.dueDate) {
        errors.push('Due date is required');
      }
      if (!data.lineItems || data.lineItems.length === 0) {
        errors.push('At least one line item is required');
      }
    }

    // Date validation
    if (data.issueDate && data.dueDate && data.dueDate < data.issueDate) {
      errors.push('Due date must be after issue date');
    }

    // Line items validation
    if (data.lineItems) {
      data.lineItems.forEach((item, index) => {
        if (!item.description || item.description.trim().length === 0) {
          errors.push(`Line item ${index + 1}: Description is required`);
        }
        if (item.quantity <= 0) {
          errors.push(`Line item ${index + 1}: Quantity must be greater than zero`);
        }
        if (item.unitPrice < 0) {
          errors.push(`Line item ${index + 1}: Unit price cannot be negative`);
        }
        if (item.taxRate !== undefined && (item.taxRate < 0 || item.taxRate > 1)) {
          errors.push(`Line item ${index + 1}: Tax rate must be between 0 and 100%`);
        }
      });
    }

    // Currency validation
    if (data.currency && !this.isValidCurrency(data.currency)) {
      errors.push('Invalid currency code');
    }

    // Exchange rate validation
    if (data.exchangeRate !== undefined && data.exchangeRate <= 0) {
      errors.push('Exchange rate must be greater than zero');
    }

    return errors;
  }

  /**
   * Validate currency code (ISO 4217)
   */
  private isValidCurrency(currency: string): boolean {
    const validCurrencies = [
      'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF', 'CNY', 'INR', 'BRL',
      'MXN', 'ZAR', 'SGD', 'HKD', 'NOK', 'SEK', 'DKK', 'PLN', 'CZK', 'HUF'
    ];
    return validCurrencies.includes(currency.toUpperCase());
  }
}
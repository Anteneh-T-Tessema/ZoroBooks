import { EntityManager, FilterQuery, FindOptions, wrap } from '@mikro-orm/core';
import { Customer } from '../models/Customer';
import { Organization } from '../models/Organization';
import { v4 as uuidv4 } from 'uuid';

export interface CreateCustomerData {
  organizationId: string;
  companyName?: string;
  contactName: string;
  email: string;
  phone?: string;
  billingAddress: {
    street1: string;
    street2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  shippingAddress?: {
    street1: string;
    street2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  paymentTerms?: string;
  creditLimit?: number;
  taxExempt?: boolean;
  taxId?: string;
  currency?: string;
  portalAccess?: boolean;
}

export interface UpdateCustomerData extends Partial<CreateCustomerData> {
  id: string;
}

export interface CustomerSearchFilters {
  organizationId: string;
  search?: string; // Search across name, email, customer number
  companyName?: string;
  email?: string;
  customerNumber?: string;
  paymentTerms?: string;
  currency?: string;
  taxExempt?: boolean;
  portalAccess?: boolean;
  creditLimitMin?: number;
  creditLimitMax?: number;
  createdAfter?: Date;
  createdBefore?: Date;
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

export class CustomerService {
  constructor(private em: EntityManager) {}

  /**
   * Create a new customer with validation and auto-generated customer number
   */
  async createCustomer(data: CreateCustomerData): Promise<Customer> {
    // Validate input data
    const validationErrors = this.validateCustomerData(data);
    if (validationErrors.length > 0) {
      throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
    }

    // Check if organization exists
    const organization = await this.em.findOne(Organization, { id: data.organizationId });
    if (!organization) {
      throw new Error('Organization not found');
    }

    // Check for duplicate email within organization
    const existingCustomer = await this.em.findOne(Customer, {
      organization: data.organizationId,
      email: data.email
    });
    if (existingCustomer) {
      throw new Error('Customer with this email already exists in the organization');
    }

    // Generate unique customer number
    const customerNumber = await this.generateCustomerNumber(data.organizationId);

    // Create customer entity
    const customer = this.em.create(Customer, {
      id: uuidv4(),
      organization,
      customerNumber,
      companyName: data.companyName,
      contactName: data.contactName,
      email: data.email,
      phone: data.phone,
      billingAddress: data.billingAddress,
      shippingAddress: data.shippingAddress,
      paymentTerms: data.paymentTerms || 'Net 30',
      creditLimit: data.creditLimit,
      taxExempt: data.taxExempt || false,
      taxId: data.taxId,
      currency: data.currency || 'USD',
      portalAccess: data.portalAccess !== undefined ? data.portalAccess : true,
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await this.em.persistAndFlush(customer);
    return customer;
  }

  /**
   * Get customer by ID with optional population
   */
  async getCustomerById(id: string, populate?: string[]): Promise<Customer | null> {
    const options: FindOptions<Customer> = {};
    if (populate && populate.length > 0) {
      options.populate = populate as any;
    }

    return await this.em.findOne(Customer, { id }, options);
  }

  /**
   * Get customer by customer number within organization
   */
  async getCustomerByNumber(organizationId: string, customerNumber: string): Promise<Customer | null> {
    return await this.em.findOne(Customer, {
      organization: organizationId,
      customerNumber
    });
  }

  /**
   * Update customer with validation
   */
  async updateCustomer(data: UpdateCustomerData): Promise<Customer> {
    const customer = await this.em.findOne(Customer, { id: data.id });
    if (!customer) {
      throw new Error('Customer not found');
    }

    // Validate update data
    const validationErrors = this.validateCustomerData(data, true);
    if (validationErrors.length > 0) {
      throw new Error(`Validation failed: ${validationErrors.join(', ')}`);
    }

    // Check for duplicate email if email is being updated
    if (data.email && data.email !== customer.email) {
      const existingCustomer = await this.em.findOne(Customer, {
        organization: customer.organization,
        email: data.email,
        id: { $ne: data.id }
      });
      if (existingCustomer) {
        throw new Error('Customer with this email already exists in the organization');
      }
    }

    // Update customer properties
    const { id, organizationId, ...updateData } = data;

    wrap(customer).assign({
      ...updateData,
      updatedAt: new Date()
    });

    await this.em.persistAndFlush(customer);
    return customer;
  }

  /**
   * Delete customer (soft delete by deactivating)
   */
  async deleteCustomer(id: string): Promise<void> {
    const customer = await this.em.findOne(Customer, { id }, {
      populate: ['invoices']
    });
    
    if (!customer) {
      throw new Error('Customer not found');
    }

    // Check if customer has any invoices
    if (customer.invoices.length > 0) {
      // Soft delete by disabling portal access and marking as inactive
      wrap(customer).assign({
        portalAccess: false,
        updatedAt: new Date()
      });
      await this.em.persistAndFlush(customer);
    } else {
      // Hard delete if no invoices exist
      await this.em.removeAndFlush(customer);
    }
  }

  /**
   * Search and filter customers with pagination
   */
  async searchCustomers(
    filters: CustomerSearchFilters,
    pagination: PaginationOptions = {}
  ): Promise<PaginatedResult<Customer>> {
    const {
      page = 1,
      limit = 20,
      sortBy = 'createdAt',
      sortOrder = 'DESC'
    } = pagination;

    const offset = (page - 1) * limit;

    // Build filter query
    const where: FilterQuery<Customer> = {
      organization: filters.organizationId
    };

    // Text search across multiple fields
    if (filters.search) {
      where.$or = [
        { contactName: { $ilike: `%${filters.search}%` } },
        { companyName: { $ilike: `%${filters.search}%` } },
        { email: { $ilike: `%${filters.search}%` } },
        { customerNumber: { $ilike: `%${filters.search}%` } }
      ];
    }

    // Specific field filters
    if (filters.companyName) {
      where.companyName = { $ilike: `%${filters.companyName}%` };
    }
    if (filters.email) {
      where.email = { $ilike: `%${filters.email}%` };
    }
    if (filters.customerNumber) {
      where.customerNumber = { $ilike: `%${filters.customerNumber}%` };
    }
    if (filters.paymentTerms) {
      where.paymentTerms = filters.paymentTerms;
    }
    if (filters.currency) {
      where.currency = filters.currency;
    }
    if (filters.taxExempt !== undefined) {
      where.taxExempt = filters.taxExempt;
    }
    if (filters.portalAccess !== undefined) {
      where.portalAccess = filters.portalAccess;
    }
    if (filters.creditLimitMin !== undefined || filters.creditLimitMax !== undefined) {
      where.creditLimit = {};
      if (filters.creditLimitMin !== undefined) {
        where.creditLimit.$gte = filters.creditLimitMin;
      }
      if (filters.creditLimitMax !== undefined) {
        where.creditLimit.$lte = filters.creditLimitMax;
      }
    }
    if (filters.createdAfter || filters.createdBefore) {
      where.createdAt = {};
      if (filters.createdAfter) {
        where.createdAt.$gte = filters.createdAfter;
      }
      if (filters.createdBefore) {
        where.createdAt.$lte = filters.createdBefore;
      }
    }

    // Execute query with pagination
    const [customers, total] = await this.em.findAndCount(Customer, where, {
      limit,
      offset,
      orderBy: { [sortBy]: sortOrder.toLowerCase() as 'asc' | 'desc' }
    });

    return {
      data: customers,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit)
    };
  }

  /**
   * Get customer balance (outstanding invoices)
   */
  async getCustomerBalance(customerId: string): Promise<{
    totalOutstanding: number;
    overdueAmount: number;
    currentAmount: number;
    currency: string;
  }> {
    const customer = await this.em.findOne(Customer, { id: customerId }, {
      populate: ['invoices', 'invoices.payments']
    });

    if (!customer) {
      throw new Error('Customer not found');
    }

    const outstandingBalance = await customer.getOutstandingBalance();
    
    // Calculate overdue vs current amounts
    let overdueAmount = 0;
    let currentAmount = 0;
    const today = new Date();

    for (const invoice of customer.invoices) {
      if (['SENT', 'VIEWED', 'OVERDUE', 'PARTIALLY_PAID'].includes(invoice.status)) {
        const paidAmount = invoice.payments.getItems()
          .filter(p => p.status === 'COMPLETED')
          .reduce((sum, p) => sum + p.amount, 0);
        
        const remainingBalance = invoice.total - paidAmount;
        
        if (invoice.dueDate < today) {
          overdueAmount += remainingBalance;
        } else {
          currentAmount += remainingBalance;
        }
      }
    }

    return {
      totalOutstanding: outstandingBalance,
      overdueAmount,
      currentAmount,
      currency: customer.currency
    };
  }

  /**
   * Generate unique customer number for organization
   */
  private async generateCustomerNumber(organizationId: string): Promise<string> {
    const organization = await this.em.findOne(Organization, { id: organizationId });
    if (!organization) {
      throw new Error('Organization not found');
    }

    // Get the highest customer number for this organization
    const lastCustomer = await this.em.findOne(Customer, 
      { organization: organizationId },
      { 
        orderBy: { customerNumber: 'DESC' },
        fields: ['customerNumber']
      }
    );

    let nextNumber = 1;
    if (lastCustomer && lastCustomer.customerNumber) {
      // Extract number from customer number (assuming format like CUST-001, CUSTOMER-0001, etc.)
      const match = lastCustomer.customerNumber.match(/(\d+)$/);
      if (match) {
        nextNumber = parseInt(match[1]) + 1;
      }
    }

    // Format with leading zeros (e.g., CUST-001, CUST-002, etc.)
    const paddedNumber = nextNumber.toString().padStart(3, '0');
    return `CUST-${paddedNumber}`;
  }

  /**
   * Validate customer data
   */
  private validateCustomerData(data: CreateCustomerData | UpdateCustomerData, isUpdate = false): string[] {
    const errors: string[] = [];

    // Required fields for creation
    if (!isUpdate) {
      if (!data.organizationId) {
        errors.push('Organization ID is required');
      }
      if (!data.contactName) {
        errors.push('Contact name is required');
      }
      if (!data.email) {
        errors.push('Email is required');
      }
      if (!data.billingAddress) {
        errors.push('Billing address is required');
      }
    }

    // Email validation
    if (data.email) {
      if (!this.isValidEmail(data.email)) {
        errors.push('Invalid email format');
      }
    }

    // Billing address validation
    if (data.billingAddress) {
      if (!data.billingAddress.street1) {
        errors.push('Billing address street1 is required');
      }
      if (!data.billingAddress.city) {
        errors.push('Billing address city is required');
      }
      if (!data.billingAddress.state) {
        errors.push('Billing address state is required');
      }
      if (!data.billingAddress.postalCode) {
        errors.push('Billing address postal code is required');
      }
      if (!data.billingAddress.country) {
        errors.push('Billing address country is required');
      }
    }

    // Shipping address validation (if provided)
    if (data.shippingAddress) {
      if (!data.shippingAddress.street1) {
        errors.push('Shipping address street1 is required');
      }
      if (!data.shippingAddress.city) {
        errors.push('Shipping address city is required');
      }
      if (!data.shippingAddress.state) {
        errors.push('Shipping address state is required');
      }
      if (!data.shippingAddress.postalCode) {
        errors.push('Shipping address postal code is required');
      }
      if (!data.shippingAddress.country) {
        errors.push('Shipping address country is required');
      }
    }

    // Credit limit validation
    if (data.creditLimit !== undefined && data.creditLimit < 0) {
      errors.push('Credit limit cannot be negative');
    }

    // Currency validation
    if (data.currency && !this.isValidCurrency(data.currency)) {
      errors.push('Invalid currency code');
    }

    // Payment terms validation
    if (data.paymentTerms && !this.isValidPaymentTerms(data.paymentTerms)) {
      errors.push('Invalid payment terms format');
    }

    return errors;
  }

  /**
   * Validate email format
   */
  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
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

  /**
   * Validate payment terms format
   */
  private isValidPaymentTerms(terms: string): boolean {
    const validTerms = [
      'Net 15', 'Net 30', 'Net 45', 'Net 60', 'Net 90',
      'Due on Receipt', 'COD', '2/10 Net 30', '1/10 Net 30'
    ];
    return validTerms.includes(terms);
  }

  /**
   * Get customer invoices with pagination and filtering
   */
  async getCustomerInvoices(
    customerId: string, 
    options: { page?: number; limit?: number; status?: string } = {}
  ): Promise<PaginatedResult<any>> {
    const { page = 1, limit = 20, status } = options;
    const offset = (page - 1) * limit;

    const customer = await this.em.findOne(Customer, { id: customerId });
    if (!customer) {
      throw new Error('Customer not found');
    }

    // Build filter for invoices
    const where: any = { customer: customerId };
    if (status) {
      where.status = status;
    }

    // Since Invoice model might not be fully implemented yet, we'll use a basic query
    // This will need to be updated once the Invoice model is available
    try {
      const [invoices, total] = await this.em.findAndCount('Invoice' as any, where, {
        limit,
        offset,
        orderBy: { 'createdAt': 'DESC' } as any,
        populate: ['payments']
      });

      return {
        data: invoices,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      };
    } catch (error) {
      // If Invoice model is not available yet, return empty result
      console.warn('Invoice model not available yet, returning empty result');
      return {
        data: [],
        total: 0,
        page,
        limit,
        totalPages: 0
      };
    }
  }

  /**
   * Get customer statistics for organization
   */
  async getCustomerStatistics(organizationId: string): Promise<{
    totalCustomers: number;
    activeCustomers: number;
    customersWithPortalAccess: number;
    averageCreditLimit: number;
    topCurrencies: Array<{ currency: string; count: number }>;
    recentCustomers: Customer[];
  }> {
    const totalCustomers = await this.em.count(Customer, { organization: organizationId });
    
    const activeCustomers = await this.em.count(Customer, {
      organization: organizationId,
      portalAccess: true
    });

    const customersWithPortalAccess = await this.em.count(Customer, {
      organization: organizationId,
      portalAccess: true
    });

    // Calculate average credit limit
    const customersWithCredit = await this.em.find(Customer, {
      organization: organizationId,
      creditLimit: { $ne: null }
    }, { fields: ['creditLimit'] });

    const averageCreditLimit = customersWithCredit.length > 0
      ? customersWithCredit.reduce((sum, c) => sum + (c.creditLimit || 0), 0) / customersWithCredit.length
      : 0;

    // Get currency distribution
    const currencyQuery = await this.em.getConnection().execute(`
      SELECT currency, COUNT(*) as count
      FROM customer
      WHERE organization_id = ?
      GROUP BY currency
      ORDER BY count DESC
      LIMIT 5
    `, [organizationId]);

    const topCurrencies = currencyQuery.map((row: any) => ({
      currency: row.currency,
      count: parseInt(row.count)
    }));

    // Get recent customers
    const recentCustomers = await this.em.find(Customer, 
      { organization: organizationId },
      { 
        orderBy: { createdAt: 'DESC' },
        limit: 5
      }
    );

    return {
      totalCustomers,
      activeCustomers,
      customersWithPortalAccess,
      averageCreditLimit,
      topCurrencies,
      recentCustomers
    };
  }
}
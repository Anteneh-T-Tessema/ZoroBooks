import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { Invoice, InvoiceStatus } from '../models/Invoice';
import { InvoiceLineItem } from '../models/InvoiceLineItem';
import { InvoiceTemplate } from '../models/InvoiceTemplate';
import { Payment, PaymentStatus } from '../models/Payment';

describe('Invoicing Models', () => {
  let orm: MikroORM;

  beforeAll(async () => {
    orm = await MikroORM.init(config);
  });

  afterAll(async () => {
    await orm.close();
  });

  describe('Database Schema', () => {
    it('should have created all invoicing tables', async () => {
      const em = orm.em.fork();
      
      // Test that we can query each table
      const customers = await em.find(Customer, {});
      const invoices = await em.find(Invoice, {});
      const lineItems = await em.find(InvoiceLineItem, {});
      const templates = await em.find(InvoiceTemplate, {});
      const payments = await em.find(Payment, {});

      expect(customers).toBeDefined();
      expect(invoices).toBeDefined();
      expect(lineItems).toBeDefined();
      expect(templates).toBeDefined();
      expect(payments).toBeDefined();
    });

    it('should have proper relationships between entities', async () => {
      const em = orm.em.fork();
      
      // Find an invoice with relationships
      const invoice = await em.findOne(Invoice, { status: InvoiceStatus.PAID }, {
        populate: ['customer', 'organization', 'template', 'lineItems', 'payments']
      });

      if (invoice) {
        expect(invoice.customer).toBeDefined();
        expect(invoice.organization).toBeDefined();
        expect(invoice.lineItems).toBeDefined();
        expect(invoice.lineItems.length).toBeGreaterThan(0);
      }
    });
  });

  describe('Invoice Model', () => {
    it('should calculate totals correctly', async () => {
      const em = orm.em.fork();
      
      const invoice = await em.findOne(Invoice, { status: InvoiceStatus.PAID }, {
        populate: ['lineItems']
      });

      if (invoice) {
        await invoice.calculateTotals();
        
        const expectedSubtotal = invoice.lineItems.getItems()
          .reduce((sum, item) => sum + item.total, 0);
        const expectedTaxAmount = invoice.lineItems.getItems()
          .reduce((sum, item) => sum + (item.total * item.taxRate), 0);
        
        expect(invoice.subtotal).toBe(expectedSubtotal);
        expect(invoice.taxAmount).toBe(expectedTaxAmount);
        expect(invoice.total).toBe(expectedSubtotal + expectedTaxAmount);
      }
    });

    it('should get paid amount correctly', async () => {
      const em = orm.em.fork();
      
      const invoice = await em.findOne(Invoice, { status: InvoiceStatus.PAID }, {
        populate: ['payments']
      });

      if (invoice) {
        const paidAmount = await invoice.getPaidAmount();
        const completedPayments = invoice.payments.getItems()
          .filter(p => p.status === PaymentStatus.COMPLETED)
          .reduce((sum, p) => sum + p.amount, 0);
        
        expect(paidAmount).toBe(completedPayments);
      }
    });

    it('should calculate remaining balance correctly', async () => {
      const em = orm.em.fork();
      
      const invoice = await em.findOne(Invoice, { status: InvoiceStatus.PARTIALLY_PAID }, {
        populate: ['payments']
      });

      if (invoice) {
        const remainingBalance = await invoice.getRemainingBalance();
        const paidAmount = await invoice.getPaidAmount();
        
        expect(remainingBalance).toBe(invoice.total - paidAmount);
        expect(remainingBalance).toBeGreaterThan(0);
      }
    });

    it('should update status correctly', async () => {
      const em = orm.em.fork();
      
      const invoice = await em.findOne(Invoice, { status: InvoiceStatus.PAID }, {
        populate: ['payments']
      });

      if (invoice) {
        const originalStatus = invoice.status;
        await invoice.updateStatus();
        
        // Status should be updated based on payment status
        expect(invoice.status).toBeDefined();
        
        // If fully paid, status should be PAID
        const paidAmount = await invoice.getPaidAmount();
        if (Math.abs(paidAmount - invoice.total) < 0.01) {
          expect(invoice.status).toBe(InvoiceStatus.PAID);
        }
      }
    });
  });

  describe('Customer Model', () => {
    it('should get outstanding balance correctly', async () => {
      const em = orm.em.fork();
      
      const customer = await em.findOne(Customer, { customerNumber: 'CUST-001' }, {
        populate: ['invoices', 'invoices.payments']
      });

      if (customer) {
        const outstandingBalance = await customer.getOutstandingBalance();
        
        expect(outstandingBalance).toBeGreaterThanOrEqual(0);
        expect(typeof outstandingBalance).toBe('number');
      }
    });

    it('should calculate average payment days', async () => {
      const em = orm.em.fork();
      
      const customer = await em.findOne(Customer, { customerNumber: 'CUST-001' }, {
        populate: ['invoices']
      });

      if (customer) {
        const avgPaymentDays = await customer.getAveragePaymentDays();
        
        expect(typeof avgPaymentDays).toBe('number');
        expect(avgPaymentDays).toBeGreaterThanOrEqual(0);
      }
    });

    it('should assess credit risk', async () => {
      const em = orm.em.fork();
      
      const customer = await em.findOne(Customer, { customerNumber: 'CUST-001' }, {
        populate: ['invoices']
      });

      if (customer) {
        const creditRisk = await customer.getCreditRisk();
        
        expect(['LOW', 'MEDIUM', 'HIGH']).toContain(creditRisk);
      }
    });
  });

  describe('Payment Model', () => {
    it('should calculate net amount correctly', async () => {
      const em = orm.em.fork();
      
      const payment = await em.findOne(Payment, { status: PaymentStatus.COMPLETED });

      if (payment) {
        payment.calculateNetAmount();
        
        expect(payment.netAmount).toBe(payment.amount - payment.processorFee);
      }
    });

    it('should determine if payment can be refunded', async () => {
      const em = orm.em.fork();
      
      const payment = await em.findOne(Payment, { status: PaymentStatus.COMPLETED });

      if (payment) {
        const canBeRefunded = await payment.canBeRefunded();
        
        expect(typeof canBeRefunded).toBe('boolean');
      }
    });

    it('should validate payment data', async () => {
      const em = orm.em.fork();
      
      const payment = await em.findOne(Payment, { status: PaymentStatus.COMPLETED });

      if (payment) {
        const errors = payment.validate();
        
        expect(Array.isArray(errors)).toBe(true);
        // For valid payments, there should be no errors
        expect(errors.length).toBe(0);
      }
    });
  });

  describe('Invoice Template Model', () => {
    it('should generate preview HTML', async () => {
      const em = orm.em.fork();
      
      const template = await em.findOne(InvoiceTemplate, { isDefault: true });

      if (template) {
        const preview = await template.generatePreview();
        
        expect(typeof preview).toBe('string');
        expect(preview).toContain('<!DOCTYPE html>');
        expect(preview).toContain('INVOICE');
      }
    });

    it('should validate template data', async () => {
      const em = orm.em.fork();
      
      const template = await em.findOne(InvoiceTemplate, { isDefault: true });

      if (template) {
        const errors = template.validate();
        
        expect(Array.isArray(errors)).toBe(true);
        // For valid templates, there should be no errors
        expect(errors.length).toBe(0);
      }
    });
  });

  describe('Database Constraints', () => {
    it('should enforce unique constraints', async () => {
      const em = orm.em.fork();
      
      const organization = await em.findOne(Organization, { name: 'Test Organization' });
      if (!organization) return;

      // Try to create a customer with duplicate email
      const existingCustomer = await em.findOne(Customer, { customerNumber: 'CUST-001' });
      if (!existingCustomer) return;

      const duplicateCustomer = em.create(Customer, {
        organization,
        customerNumber: 'UNIQUE-001',
        contactName: 'Test User',
        email: existingCustomer.email, // Duplicate email
        billingAddress: {
          street1: '123 Test St',
          city: 'Test City',
          state: 'TS',
          postalCode: '12345',
          country: 'US'
        },
        paymentTerms: 'Net 30',
        currency: 'USD',
        portalAccess: true,
        taxExempt: false,
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await expect(em.persistAndFlush(duplicateCustomer)).rejects.toThrow();
    });

    it('should enforce check constraints', async () => {
      const em = orm.em.fork();
      
      const organization = await em.findOne(Organization, { name: 'Test Organization' });
      const customer = await em.findOne(Customer, { customerNumber: 'CUST-001' });
      if (!organization || !customer) return;

      // Try to create an invoice with negative total
      const invalidInvoice = em.create(Invoice, {
        invoiceNumber: 'INVALID-001',
        customer,
        organization,
        status: InvoiceStatus.DRAFT,
        issueDate: new Date(),
        dueDate: new Date(),
        subtotal: -100, // Invalid negative amount
        taxAmount: 0,
        total: -100, // Invalid negative amount
        currency: 'USD',
        paymentTerms: 'Net 30',
        createdAt: new Date(),
        updatedAt: new Date()
      });

      await expect(em.persistAndFlush(invalidInvoice)).rejects.toThrow();
    });
  });
});
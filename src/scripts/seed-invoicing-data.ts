import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { InvoiceTemplate } from '../models/InvoiceTemplate';
import { Invoice, InvoiceStatus } from '../models/Invoice';
import { InvoiceLineItem } from '../models/InvoiceLineItem';
import { Payment, PaymentStatus } from '../models/Payment';
import { ChartOfAccount } from '../models/ChartOfAccount';
import { v4 as uuidv4 } from 'uuid';

async function seedInvoicingData() {
  const orm = await MikroORM.init(config);
  const em = orm.em.fork();

  try {
    console.log('🌱 Starting invoicing data seeding...');

    // Find or create a test organization
    let organization = await em.findOne(Organization, { name: 'Test Organization' });
    if (!organization) {
      organization = em.create(Organization, {
        id: uuidv4(),
        name: 'Test Organization',
        created_at: new Date(),
        updated_at: new Date()
      });
      await em.persistAndFlush(organization);
      console.log('✅ Created test organization');
    }

    // Find some chart of accounts for line items
    const revenueAccount = await em.findOne(ChartOfAccount, { 
      organization: organization,
      account_type: 'REVENUE' as any
    });

    // Create invoice template
    const defaultTemplate = em.create(InvoiceTemplate, {
      organization,
      name: 'Default Professional Template',
      isDefault: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      templateData: {
        layout: 'professional',
        logo: {
          url: 'https://example.com/logo.png',
          position: 'left',
          size: { width: 150, height: 60 }
        },
        colors: {
          primary: '#2563eb',
          secondary: '#1e40af',
          text: '#1f2937',
          background: '#ffffff',
          accent: '#3b82f6'
        },
        fonts: {
          header: 'Inter',
          body: 'Inter',
          size: {
            header: 24,
            body: 14,
            small: 12
          }
        },
        fields: [
          {
            name: 'invoice_number',
            label: 'Invoice Number',
            type: 'text',
            required: true,
            position: { x: 400, y: 100 },
            size: { width: 200, height: 30 }
          },
          {
            name: 'issue_date',
            label: 'Issue Date',
            type: 'date',
            required: true,
            position: { x: 400, y: 140 },
            size: { width: 200, height: 30 }
          },
          {
            name: 'due_date',
            label: 'Due Date',
            type: 'date',
            required: true,
            position: { x: 400, y: 180 },
            size: { width: 200, height: 30 }
          }
        ],
        showPaymentInstructions: true,
        showTermsAndConditions: true,
        footerText: 'Thank you for your business!'
      }
    });

    // Create customers
    const customers = [
      {
        customerNumber: 'CUST-001',
        companyName: 'Acme Corporation',
        contactName: 'John Smith',
        email: 'john.smith@acme.com',
        phone: '+1-555-0123',
        billingAddress: {
          street1: '123 Business Ave',
          street2: 'Suite 100',
          city: 'New York',
          state: 'NY',
          postalCode: '10001',
          country: 'US'
        },
        paymentTerms: 'Net 30',
        creditLimit: 50000,
        currency: 'USD',
        taxExempt: false
      },
      {
        customerNumber: 'CUST-002',
        companyName: 'Tech Solutions Inc',
        contactName: 'Sarah Johnson',
        email: 'sarah.johnson@techsolutions.com',
        phone: '+1-555-0456',
        billingAddress: {
          street1: '456 Innovation Dr',
          city: 'San Francisco',
          state: 'CA',
          postalCode: '94105',
          country: 'US'
        },
        paymentTerms: 'Net 15',
        creditLimit: 25000,
        currency: 'USD',
        taxExempt: false
      },
      {
        customerNumber: 'CUST-003',
        companyName: 'Global Enterprises Ltd',
        contactName: 'Michael Brown',
        email: 'michael.brown@globalent.com',
        phone: '+1-555-0789',
        billingAddress: {
          street1: '789 Commerce St',
          city: 'Chicago',
          state: 'IL',
          postalCode: '60601',
          country: 'US'
        },
        paymentTerms: 'Net 45',
        creditLimit: 100000,
        currency: 'USD',
        taxExempt: true,
        taxId: 'TAX123456789'
      }
    ];

    const createdCustomers = [];
    for (const customerData of customers) {
      const customer = em.create(Customer, {
        organization,
        ...customerData,
        portalAccess: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      createdCustomers.push(customer);
    }

    await em.persistAndFlush([defaultTemplate, ...createdCustomers]);
    console.log('✅ Created invoice template and customers');

    // Create invoices with different statuses
    const invoices = [];
    
    // Invoice 1: Paid invoice
    const invoice1 = em.create(Invoice, {
      invoiceNumber: 'INV-2024-001',
      customer: createdCustomers[0],
      organization,
      template: defaultTemplate,
      status: InvoiceStatus.PAID,
      issueDate: new Date('2024-01-15'),
      dueDate: new Date('2024-02-14'),
      subtotal: 5000.00,
      taxAmount: 500.00,
      total: 5500.00,
      currency: 'USD',
      paymentTerms: 'Net 30',
      notes: 'Professional services for Q1 2024',
      paidAt: new Date('2024-02-10'),
      createdAt: new Date(),
      updatedAt: new Date()
    });

    // Invoice 2: Overdue invoice
    const invoice2 = em.create(Invoice, {
      invoiceNumber: 'INV-2024-002',
      customer: createdCustomers[1],
      organization,
      template: defaultTemplate,
      status: InvoiceStatus.OVERDUE,
      issueDate: new Date('2024-01-01'),
      dueDate: new Date('2024-01-16'),
      subtotal: 2500.00,
      taxAmount: 250.00,
      total: 2750.00,
      currency: 'USD',
      paymentTerms: 'Net 15',
      notes: 'Website development services',
      sentAt: new Date('2024-01-01'),
      createdAt: new Date(),
      updatedAt: new Date()
    });

    // Invoice 3: Recent sent invoice
    const invoice3 = em.create(Invoice, {
      invoiceNumber: 'INV-2024-003',
      customer: createdCustomers[2],
      organization,
      template: defaultTemplate,
      status: InvoiceStatus.SENT,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 45 * 24 * 60 * 60 * 1000), // 45 days from now
      subtotal: 10000.00,
      taxAmount: 0.00, // Tax exempt customer
      total: 10000.00,
      currency: 'USD',
      paymentTerms: 'Net 45',
      notes: 'Enterprise consulting services',
      sentAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date()
    });

    // Invoice 4: Draft invoice
    const invoice4 = em.create(Invoice, {
      invoiceNumber: 'INV-2024-004',
      customer: createdCustomers[0],
      organization,
      template: defaultTemplate,
      status: InvoiceStatus.DRAFT,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
      subtotal: 3750.00,
      taxAmount: 375.00,
      total: 4125.00,
      currency: 'USD',
      paymentTerms: 'Net 30',
      notes: 'Monthly retainer services',
      createdAt: new Date(),
      updatedAt: new Date()
    });

    invoices.push(invoice1, invoice2, invoice3, invoice4);
    await em.persistAndFlush(invoices);
    console.log('✅ Created sample invoices');

    // Create line items for invoices
    const lineItems = [];

    // Line items for Invoice 1
    lineItems.push(
      em.create(InvoiceLineItem, {
        invoice: invoice1,
        description: 'Strategic Consulting',
        quantity: 40,
        unitPrice: 100.00,
        taxRate: 0.10,
        total: 4000.00,
        account: revenueAccount,
        createdAt: new Date()
      }),
      em.create(InvoiceLineItem, {
        invoice: invoice1,
        description: 'Project Management',
        quantity: 20,
        unitPrice: 50.00,
        taxRate: 0.10,
        total: 1000.00,
        account: revenueAccount,
        createdAt: new Date()
      })
    );

    // Line items for Invoice 2
    lineItems.push(
      em.create(InvoiceLineItem, {
        invoice: invoice2,
        description: 'Website Design',
        quantity: 1,
        unitPrice: 1500.00,
        taxRate: 0.10,
        total: 1500.00,
        account: revenueAccount,
        createdAt: new Date()
      }),
      em.create(InvoiceLineItem, {
        invoice: invoice2,
        description: 'Website Development',
        quantity: 1,
        unitPrice: 1000.00,
        taxRate: 0.10,
        total: 1000.00,
        account: revenueAccount,
        createdAt: new Date()
      })
    );

    // Line items for Invoice 3
    lineItems.push(
      em.create(InvoiceLineItem, {
        invoice: invoice3,
        description: 'Enterprise Architecture Review',
        quantity: 80,
        unitPrice: 125.00,
        taxRate: 0.00, // Tax exempt
        total: 10000.00,
        account: revenueAccount,
        createdAt: new Date()
      })
    );

    // Line items for Invoice 4
    lineItems.push(
      em.create(InvoiceLineItem, {
        invoice: invoice4,
        description: 'Monthly Retainer - Development',
        quantity: 1,
        unitPrice: 2500.00,
        taxRate: 0.10,
        total: 2500.00,
        account: revenueAccount,
        createdAt: new Date()
      }),
      em.create(InvoiceLineItem, {
        invoice: invoice4,
        description: 'Monthly Retainer - Support',
        quantity: 1,
        unitPrice: 1250.00,
        taxRate: 0.10,
        total: 1250.00,
        account: revenueAccount,
        createdAt: new Date()
      })
    );

    await em.persistAndFlush(lineItems);
    console.log('✅ Created invoice line items');

    // Create payments
    const payments = [];

    // Payment for Invoice 1 (fully paid)
    const payment1 = em.create(Payment, {
      invoice: invoice1,
      customer: createdCustomers[0],
      organization,
      amount: 5500.00,
      currency: 'USD',
      paymentMethod: {
        type: 'CREDIT_CARD',
        last4: '4242',
        brand: 'Visa',
        expiryMonth: 12,
        expiryYear: 2025
      },
      paymentProcessor: 'stripe',
      processorTransactionId: 'pi_test_1234567890',
      processorFee: 165.00, // 3% fee
      netAmount: 5335.00,
      status: PaymentStatus.COMPLETED,
      processedAt: new Date('2024-02-10'),
      metadata: {
        stripePaymentIntentId: 'pi_test_1234567890',
        customerIp: '192.168.1.1'
      },
      createdAt: new Date(),
      updatedAt: new Date()
    });

    // Partial payment for Invoice 2 (overdue)
    const payment2 = em.create(Payment, {
      invoice: invoice2,
      customer: createdCustomers[1],
      organization,
      amount: 1000.00,
      currency: 'USD',
      paymentMethod: {
        type: 'ACH',
        last4: '1234',
        bankName: 'Chase Bank',
        accountType: 'checking'
      },
      paymentProcessor: 'stripe',
      processorTransactionId: 'pi_test_0987654321',
      processorFee: 5.00, // ACH fee
      netAmount: 995.00,
      status: PaymentStatus.COMPLETED,
      processedAt: new Date('2024-01-20'),
      metadata: {
        achTransferId: 'ach_test_0987654321'
      },
      createdAt: new Date(),
      updatedAt: new Date()
    });

    payments.push(payment1, payment2);
    await em.persistAndFlush(payments);
    console.log('✅ Created sample payments');

    // Update invoice statuses based on payments
    await invoice1.updateStatus();
    await invoice2.updateStatus();
    await em.persistAndFlush([invoice1, invoice2]);

    console.log('🎉 Invoicing data seeding completed successfully!');
    console.log(`
📊 Summary:
- Created 1 invoice template
- Created 3 customers
- Created 4 invoices (1 paid, 1 overdue, 1 sent, 1 draft)
- Created ${lineItems.length} line items
- Created 2 payments
    `);

  } catch (error) {
    console.error('❌ Error seeding invoicing data:', error);
    throw error;
  } finally {
    await orm.close();
  }
}

// Run the seeding if this file is executed directly
if (require.main === module) {
  seedInvoicingData()
    .then(() => {
      console.log('✅ Seeding completed');
      process.exit(0);
    })
    .catch((error) => {
      console.error('❌ Seeding failed:', error);
      process.exit(1);
    });
}

export { seedInvoicingData };
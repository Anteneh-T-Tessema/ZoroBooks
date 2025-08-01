import { MikroORM } from '@mikro-orm/core';
import { Invoice } from '../entities/Invoice';
import { Customer } from '../entities/Customer';
import { Payment } from '../entities/Payment';
import { InvoiceLineItem } from '../entities/InvoiceLineItem';
import mikroOrmConfig from '../config/mikro-orm.config';

async function generateSampleData() {
  console.log('🎲 Generating sample data for analytics testing...');

  try {
    const orm = await MikroORM.init(mikroOrmConfig);
    const em = orm.em.fork();

    const organizationId = 'test-org-analytics';

    // Create sample customers
    const customers = [];
    for (let i = 1; i <= 10; i++) {
      const customer = em.create(Customer, {
        organizationId,
        customerNumber: `CUST-${i.toString().padStart(3, '0')}`,
        companyName: `Test Company ${i}`,
        contactName: `Contact Person ${i}`,
        email: `customer${i}@example.com`,
        phone: `555-000-${i.toString().padStart(4, '0')}`,
        billingAddress: {
          street1: `${i}00 Test Street`,
          city: 'Test City',
          state: 'TS',
          postalCode: `1000${i}`,
          country: 'US'
        },
        paymentTerms: 'Net 30',
        currency: 'USD',
        portalAccess: true
      });
      customers.push(customer);
    }

    await em.persistAndFlush(customers);
    console.log('✅ Created 10 sample customers');

    // Create sample invoices with different statuses and dates
    const invoices = [];
    const statuses = ['DRAFT', 'SENT', 'VIEWED', 'PAID', 'PARTIALLY_PAID', 'OVERDUE'];
    
    for (let i = 1; i <= 50; i++) {
      const customer = customers[Math.floor(Math.random() * customers.length)];
      const status = statuses[Math.floor(Math.random() * statuses.length)];
      
      // Generate dates over the last 6 months
      const issueDate = new Date();
      issueDate.setDate(issueDate.getDate() - Math.floor(Math.random() * 180));
      
      const dueDate = new Date(issueDate);
      dueDate.setDate(dueDate.getDate() + 30);

      const subtotal = Math.floor(Math.random() * 5000) + 500; // $500 - $5500
      const taxAmount = subtotal * 0.08; // 8% tax
      const total = subtotal + taxAmount;

      const invoice = em.create(Invoice, {
        organizationId,
        invoiceNumber: `INV-${i.toString().padStart(4, '0')}`,
        customerId: customer.id,
        status,
        issueDate,
        dueDate,
        subtotal,
        taxAmount,
        total,
        currency: 'USD',
        paymentTerms: 'Net 30',
        notes: `Sample invoice ${i} for testing analytics`
      });

      invoices.push(invoice);
    }

    await em.persistAndFlush(invoices);
    console.log('✅ Created 50 sample invoices');

    // Create sample line items for invoices
    const lineItems = [];
    for (const invoice of invoices) {
      const numItems = Math.floor(Math.random() * 3) + 1; // 1-3 line items per invoice
      
      for (let j = 1; j <= numItems; j++) {
        const quantity = Math.floor(Math.random() * 10) + 1;
        const unitPrice = Math.floor(Math.random() * 200) + 50;
        const taxRate = 0.08;
        const total = quantity * unitPrice;

        const lineItem = em.create(InvoiceLineItem, {
          invoiceId: invoice.id,
          description: `Sample Product ${j}`,
          quantity,
          unitPrice,
          taxRate,
          total
        });

        lineItems.push(lineItem);
      }
    }

    await em.persistAndFlush(lineItems);
    console.log('✅ Created line items for invoices');

    // Create sample payments for paid and partially paid invoices
    const payments = [];
    const paidInvoices = invoices.filter(inv => inv.status === 'PAID' || inv.status === 'PARTIALLY_PAID');

    for (const invoice of paidInvoices) {
      const isPartiallyPaid = invoice.status === 'PARTIALLY_PAID';
      const paymentAmount = isPartiallyPaid ? 
        Math.floor(invoice.total * (0.3 + Math.random() * 0.4)) : // 30-70% for partial
        invoice.total; // Full amount for paid

      const processedAt = new Date(invoice.issueDate);
      processedAt.setDate(processedAt.getDate() + Math.floor(Math.random() * 45)); // Paid within 45 days

      const payment = em.create(Payment, {
        invoiceId: invoice.id,
        customerId: invoice.customerId,
        organizationId,
        amount: paymentAmount,
        currency: 'USD',
        paymentMethod: {
          type: 'CREDIT_CARD',
          last4: '1234',
          brand: 'Visa',
          expiryMonth: 12,
          expiryYear: 2025
        },
        paymentProcessor: 'stripe',
        processorTransactionId: `txn_${Math.random().toString(36).substr(2, 9)}`,
        status: 'COMPLETED',
        processedAt
      });

      payments.push(payment);
    }

    await em.persistAndFlush(payments);
    console.log(`✅ Created ${payments.length} sample payments`);

    await orm.close();
    console.log('🎉 Sample data generation completed successfully!');
    console.log(`📊 Generated data for organization: ${organizationId}`);

  } catch (error) {
    console.error('❌ Sample data generation failed:', error);
    process.exit(1);
  }
}

// Run the generator if this script is executed directly
if (require.main === module) {
  generateSampleData().catch(console.error);
}

export { generateSampleData };
import request from 'supertest';
import { Express } from 'express';
import { MikroORM } from '@mikro-orm/core';
import { createApp } from '../../app';
import { TestSetup, TestDatabase } from '../setup/testSetup';

describe('Complete Invoice Workflow E2E Tests', () => {
  let app: Express;
  let testDb: TestDatabase;
  let authToken: string;
  let customerId: string;

  beforeAll(async () => {
    testDb = await TestSetup.createTestDatabase('invoice_workflow_e2e');
    app = await createApp(testDb.orm);
    authToken = 'test-auth-token';
    
    // Mock authentication
    jest.mock('../../middleware/auth', () => ({
      authenticateToken: (req: any, res: any, next: any) => {
        req.user = {
          id: 'test-user-id',
          organizationId: 'test-org-id',
          email: 'test@example.com'
        };
        next();
      }
    }));

    // Create a test customer for all invoice tests
    const customerResponse = await request(app)
      .post('/api/v1/customers')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        companyName: 'E2E Test Company',
        contactName: 'John Doe',
        email: 'john@e2etest.com',
        phone: '+1-555-123-4567',
        billingAddress: {
          street1: '123 E2E Test Street',
          city: 'Test City',
          state: 'TS',
          postalCode: '12345',
          country: 'US'
        },
        paymentTerms: 'Net 30',
        creditLimit: 50000.00,
        currency: 'USD',
        portalAccess: true
      });

    customerId = customerResponse.body.data.id;
  });

  afterAll(async () => {
    await TestSetup.cleanupTestDatabase('invoice_workflow_e2e');
  });

  describe('Complete Invoice Lifecycle', () => {
    let invoiceId: string;
    let paymentId: string;

    it('should complete the full invoice workflow: create → send → view → pay → record', async () => {
      // Step 1: Create Invoice
      console.log('Step 1: Creating invoice...');
      const createInvoiceResponse = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          customerId,
          issueDate: '2024-07-30',
          dueDate: '2024-08-29',
          paymentTerms: 'Net 30',
          currency: 'USD',
          notes: 'E2E Test Invoice - Thank you for your business!',
          lineItems: [
            {
              description: 'Professional Services - Development',
              quantity: 40,
              unitPrice: 150.00,
              taxRate: 0.08
            },
            {
              description: 'Software License - Annual',
              quantity: 1,
              unitPrice: 2000.00,
              taxRate: 0.08
            }
          ]
        })
        .expect(201);

      expect(createInvoiceResponse.body.success).toBe(true);
      expect(createInvoiceResponse.body.data.status).toBe('DRAFT');
      expect(createInvoiceResponse.body.data.subtotal).toBe(8000.00); // 40*150 + 1*2000
      expect(createInvoiceResponse.body.data.taxAmount).toBe(640.00); // 8000 * 0.08
      expect(createInvoiceResponse.body.data.total).toBe(8640.00);
      
      invoiceId = createInvoiceResponse.body.data.id;
      console.log(`✅ Invoice created: ${createInvoiceResponse.body.data.invoiceNumber}`);

      // Step 2: Send Invoice
      console.log('Step 2: Sending invoice...');
      const sendInvoiceResponse = await request(app)
        .post(`/api/v1/invoices/${invoiceId}/send`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(sendInvoiceResponse.body.success).toBe(true);
      console.log('✅ Invoice sent to customer');

      // Verify invoice status changed to SENT
      const sentInvoiceResponse = await request(app)
        .get(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(sentInvoiceResponse.body.data.status).toBe('SENT');

      // Step 3: Generate PDF
      console.log('Step 3: Generating PDF...');
      const pdfResponse = await request(app)
        .get(`/api/v1/invoices/${invoiceId}/pdf`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(pdfResponse.headers['content-type']).toBe('application/pdf');
      expect(pdfResponse.body.length).toBeGreaterThan(0);
      console.log('✅ PDF generated successfully');

      // Step 4: Simulate Customer Portal View
      console.log('Step 4: Simulating customer portal view...');
      const portalViewResponse = await request(app)
        .get(`/api/v1/portal/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(portalViewResponse.body.success).toBe(true);
      console.log('✅ Customer viewed invoice in portal');

      // Step 5: Process Payment
      console.log('Step 5: Processing payment...');
      const paymentResponse = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          invoiceId,
          amount: 8640.00,
          currency: 'USD',
          paymentMethod: {
            type: 'CREDIT_CARD',
            token: 'tok_test_visa_4242424242424242',
            saveMethod: false
          },
          description: 'Payment for E2E Test Invoice'
        })
        .expect(201);

      expect(paymentResponse.body.success).toBe(true);
      expect(paymentResponse.body.data.status).toBe('COMPLETED');
      expect(paymentResponse.body.data.amount).toBe(8640.00);
      
      paymentId = paymentResponse.body.data.id;
      console.log('✅ Payment processed successfully');

      // Step 6: Verify Invoice Status Updated
      console.log('Step 6: Verifying invoice status...');
      const paidInvoiceResponse = await request(app)
        .get(`/api/v1/invoices/${invoiceId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(paidInvoiceResponse.body.data.status).toBe('PAID');
      console.log('✅ Invoice status updated to PAID');

      // Step 7: Verify Accounting Journal Entry
      console.log('Step 7: Verifying accounting entries...');
      const journalResponse = await request(app)
        .get(`/api/v1/accounting/journal?invoiceId=${invoiceId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(journalResponse.body.success).toBe(true);
      expect(journalResponse.body.data.entries.length).toBeGreaterThan(0);
      
      // Should have entries for accounts receivable and revenue
      const entries = journalResponse.body.data.entries;
      const hasReceivableEntry = entries.some((entry: any) => 
        entry.accountType === 'ACCOUNTS_RECEIVABLE'
      );
      const hasRevenueEntry = entries.some((entry: any) => 
        entry.accountType === 'REVENUE'
      );
      
      expect(hasReceivableEntry).toBe(true);
      expect(hasRevenueEntry).toBe(true);
      console.log('✅ Accounting entries created correctly');

      // Step 8: Verify Analytics Update
      console.log('Step 8: Verifying analytics...');
      const analyticsResponse = await request(app)
        .get('/api/v1/analytics/dashboard')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(analyticsResponse.body.success).toBe(true);
      expect(analyticsResponse.body.data.statusSummary.paid).toBeGreaterThan(0);
      expect(analyticsResponse.body.data.salesMetrics.totalRevenue).toBeGreaterThan(0);
      console.log('✅ Analytics updated correctly');

      console.log('🎉 Complete invoice workflow test passed!');
    });

    it('should handle partial payment workflow', async () => {
      // Create another invoice for partial payment test
      const invoiceResponse = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          customerId,
          issueDate: '2024-07-30',
          dueDate: '2024-08-29',
          currency: 'USD',
          lineItems: [
            {
              description: 'Consulting Services',
              quantity: 20,
              unitPrice: 100.00,
              taxRate: 0.08
            }
          ]
        })
        .expect(201);

      const partialInvoiceId = invoiceResponse.body.data.id;
      const totalAmount = invoiceResponse.body.data.total; // Should be 2160.00

      // Send the invoice
      await request(app)
        .post(`/api/v1/invoices/${partialInvoiceId}/send`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // Make partial payment (50% of total)
      const partialAmount = totalAmount * 0.5;
      const partialPaymentResponse = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          invoiceId: partialInvoiceId,
          amount: partialAmount,
          currency: 'USD',
          paymentMethod: {
            type: 'ACH',
            token: 'ach_test_token'
          },
          description: 'Partial payment'
        })
        .expect(201);

      expect(partialPaymentResponse.body.success).toBe(true);

      // Verify invoice status is PARTIALLY_PAID
      const partialInvoiceStatusResponse = await request(app)
        .get(`/api/v1/invoices/${partialInvoiceId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(partialInvoiceStatusResponse.body.data.status).toBe('PARTIALLY_PAID');

      // Make remaining payment
      const remainingAmount = totalAmount - partialAmount;
      await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          invoiceId: partialInvoiceId,
          amount: remainingAmount,
          currency: 'USD',
          paymentMethod: {
            type: 'CREDIT_CARD',
            token: 'tok_test_visa_4242424242424242'
          },
          description: 'Final payment'
        })
        .expect(201);

      // Verify invoice is now fully paid
      const finalInvoiceStatusResponse = await request(app)
        .get(`/api/v1/invoices/${partialInvoiceId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(finalInvoiceStatusResponse.body.data.status).toBe('PAID');
      console.log('✅ Partial payment workflow completed successfully');
    });

    it('should handle payment failure and retry workflow', async () => {
      // Create invoice for payment failure test
      const invoiceResponse = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          customerId,
          issueDate: '2024-07-30',
          dueDate: '2024-08-29',
          currency: 'USD',
          lineItems: [
            {
              description: 'Test Service',
              quantity: 1,
              unitPrice: 500.00,
              taxRate: 0.08
            }
          ]
        })
        .expect(201);

      const failureInvoiceId = invoiceResponse.body.data.id;

      // Send the invoice
      await request(app)
        .post(`/api/v1/invoices/${failureInvoiceId}/send`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // Attempt payment with card that will be declined
      const failedPaymentResponse = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          invoiceId: failureInvoiceId,
          amount: 540.00,
          currency: 'USD',
          paymentMethod: {
            type: 'CREDIT_CARD',
            token: 'tok_test_declined_card'
          },
          description: 'Payment that will fail'
        })
        .expect(402); // Payment Required - card declined

      expect(failedPaymentResponse.body.success).toBe(false);
      expect(failedPaymentResponse.body.error.code).toBe('PAYMENT_DECLINED');

      // Verify invoice status remains SENT
      const invoiceStatusResponse = await request(app)
        .get(`/api/v1/invoices/${failureInvoiceId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(invoiceStatusResponse.body.data.status).toBe('SENT');

      // Retry with valid payment method
      const retryPaymentResponse = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          invoiceId: failureInvoiceId,
          amount: 540.00,
          currency: 'USD',
          paymentMethod: {
            type: 'CREDIT_CARD',
            token: 'tok_test_visa_4242424242424242'
          },
          description: 'Retry payment with valid card'
        })
        .expect(201);

      expect(retryPaymentResponse.body.success).toBe(true);
      expect(retryPaymentResponse.body.data.status).toBe('COMPLETED');

      console.log('✅ Payment failure and retry workflow completed successfully');
    });
  });

  describe('Multi-Currency Invoice Workflow', () => {
    it('should handle multi-currency invoice and payment', async () => {
      // Create EUR customer
      const eurCustomerResponse = await request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          companyName: 'European Test Company',
          contactName: 'Marie Dubois',
          email: 'marie@eurtest.com',
          billingAddress: {
            street1: '123 Rue de Test',
            city: 'Paris',
            state: 'IDF',
            postalCode: '75001',
            country: 'FR'
          },
          currency: 'EUR'
        });

      const eurCustomerId = eurCustomerResponse.body.data.id;

      // Create EUR invoice
      const eurInvoiceResponse = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          customerId: eurCustomerId,
          issueDate: '2024-07-30',
          dueDate: '2024-08-29',
          currency: 'EUR',
          lineItems: [
            {
              description: 'European Consulting',
              quantity: 10,
              unitPrice: 120.00,
              taxRate: 0.20 // EU VAT
            }
          ]
        })
        .expect(201);

      expect(eurInvoiceResponse.body.data.currency).toBe('EUR');
      expect(eurInvoiceResponse.body.data.total).toBe(1440.00); // 1200 + 240 VAT

      const eurInvoiceId = eurInvoiceResponse.body.data.id;

      // Send EUR invoice
      await request(app)
        .post(`/api/v1/invoices/${eurInvoiceId}/send`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // Process EUR payment
      const eurPaymentResponse = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          invoiceId: eurInvoiceId,
          amount: 1440.00,
          currency: 'EUR',
          paymentMethod: {
            type: 'CREDIT_CARD',
            token: 'tok_test_visa_eur'
          },
          description: 'EUR payment'
        })
        .expect(201);

      expect(eurPaymentResponse.body.data.currency).toBe('EUR');
      expect(eurPaymentResponse.body.data.status).toBe('COMPLETED');

      console.log('✅ Multi-currency workflow completed successfully');
    });
  });

  describe('Recurring Billing Workflow', () => {
    it('should set up and process recurring billing', async () => {
      // Set up recurring billing
      const recurringSetupResponse = await request(app)
        .post('/api/v1/recurring-billing')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          customerId,
          frequency: 'MONTHLY',
          startDate: '2024-08-01',
          endDate: '2025-07-31',
          invoiceTemplate: {
            lineItems: [
              {
                description: 'Monthly Subscription',
                quantity: 1,
                unitPrice: 99.00,
                taxRate: 0.08
              }
            ]
          },
          paymentMethodId: 'pm_test_saved_card',
          autoCharge: true
        })
        .expect(201);

      expect(recurringSetupResponse.body.success).toBe(true);
      const recurringId = recurringSetupResponse.body.data.id;

      // Simulate automated billing run
      const billingRunResponse = await request(app)
        .post(`/api/v1/recurring-billing/${recurringId}/process`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(billingRunResponse.body.success).toBe(true);
      expect(billingRunResponse.body.data.invoicesCreated).toBeGreaterThan(0);

      console.log('✅ Recurring billing workflow completed successfully');
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle invoice creation with invalid customer', async () => {
      const invalidCustomerId = '123e4567-e89b-12d3-a456-426614174000';
      
      const response = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          customerId: invalidCustomerId,
          lineItems: [
            {
              description: 'Test Service',
              quantity: 1,
              unitPrice: 100.00
            }
          ]
        })
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('CUSTOMER_NOT_FOUND');
    });

    it('should handle payment for non-existent invoice', async () => {
      const invalidInvoiceId = '123e4567-e89b-12d3-a456-426614174000';
      
      const response = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          invoiceId: invalidInvoiceId,
          amount: 100.00,
          paymentMethod: {
            type: 'CREDIT_CARD',
            token: 'tok_test_visa'
          }
        })
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.error.code).toBe('INVOICE_NOT_FOUND');
    });

    it('should handle overpayment scenario', async () => {
      // Create small invoice
      const invoiceResponse = await request(app)
        .post('/api/v1/invoices')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          customerId,
          lineItems: [
            {
              description: 'Small Service',
              quantity: 1,
              unitPrice: 50.00,
              taxRate: 0.08
            }
          ]
        })
        .expect(201);

      const smallInvoiceId = invoiceResponse.body.data.id;
      const invoiceTotal = invoiceResponse.body.data.total; // 54.00

      // Send invoice
      await request(app)
        .post(`/api/v1/invoices/${smallInvoiceId}/send`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      // Attempt overpayment
      const overpaymentResponse = await request(app)
        .post('/api/v1/payments')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          invoiceId: smallInvoiceId,
          amount: invoiceTotal + 100.00, // Overpay by $100
          currency: 'USD',
          paymentMethod: {
            type: 'CREDIT_CARD',
            token: 'tok_test_visa_4242424242424242'
          }
        })
        .expect(400);

      expect(overpaymentResponse.body.success).toBe(false);
      expect(overpaymentResponse.body.error.code).toBe('OVERPAYMENT_NOT_ALLOWED');
    });
  });
});
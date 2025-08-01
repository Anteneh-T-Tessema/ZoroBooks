import request from 'supertest';
import { Express } from 'express';
import { MikroORM } from '@mikro-orm/core';
import { createApp } from '../../app';
import { TestSetup, TestDatabase } from '../setup/testSetup';
import { performance } from 'perf_hooks';

describe('High Volume Performance Tests', () => {
  let app: Express;
  let testDb: TestDatabase;
  let authToken: string;
  let customerIds: string[] = [];

  beforeAll(async () => {
    testDb = await TestSetup.createTestDatabase('performance_tests');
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

    // Increase timeout for performance tests
    jest.setTimeout(120000); // 2 minutes

    // Create test customers for performance tests
    console.log('Setting up test customers for performance tests...');
    const customerPromises = [];
    
    for (let i = 1; i <= 100; i++) {
      const customerPromise = request(app)
        .post('/api/v1/customers')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          companyName: `Performance Test Company ${i}`,
          contactName: `Contact ${i}`,
          email: `perf${i}@test.com`,
          billingAddress: {
            street1: `${i} Performance Street`,
            city: 'Test City',
            state: 'TS',
            postalCode: `${10000 + i}`,
            country: 'US'
          },
          currency: 'USD'
        });
      
      customerPromises.push(customerPromise);
    }

    const customerResponses = await Promise.all(customerPromises);
    customerIds = customerResponses.map(response => response.body.data.id);
    console.log(`✅ Created ${customerIds.length} test customers`);
  });

  afterAll(async () => {
    await TestSetup.cleanupTestDatabase('performance_tests');
  });

  describe('Bulk Invoice Creation Performance', () => {
    it('should handle creating 1000 invoices within acceptable time', async () => {
      const startTime = performance.now();
      const batchSize = 50;
      const totalInvoices = 1000;
      const batches = Math.ceil(totalInvoices / batchSize);
      
      console.log(`Creating ${totalInvoices} invoices in ${batches} batches of ${batchSize}...`);

      const allPromises = [];
      
      for (let batch = 0; batch < batches; batch++) {
        const batchPromises = [];
        
        for (let i = 0; i < batchSize && (batch * batchSize + i) < totalInvoices; i++) {
          const invoiceIndex = batch * batchSize + i;
          const customerId = customerIds[invoiceIndex % customerIds.length];
          
          const invoicePromise = request(app)
            .post('/api/v1/invoices')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              customerId,
              issueDate: '2024-07-30',
              dueDate: '2024-08-29',
              currency: 'USD',
              notes: `Performance test invoice ${invoiceIndex + 1}`,
              lineItems: [
                {
                  description: `Service ${invoiceIndex + 1}`,
                  quantity: Math.floor(Math.random() * 10) + 1,
                  unitPrice: Math.floor(Math.random() * 200) + 50,
                  taxRate: 0.08
                }
              ]
            });
          
          batchPromises.push(invoicePromise);
        }
        
        // Process batch
        const batchResults = await Promise.all(batchPromises);
        allPromises.push(...batchResults);
        
        console.log(`✅ Completed batch ${batch + 1}/${batches}`);
      }

      const endTime = performance.now();
      const totalTime = endTime - startTime;
      const averageTimePerInvoice = totalTime / totalInvoices;

      console.log(`📊 Performance Results:`);
      console.log(`   - Total invoices created: ${allPromises.length}`);
      console.log(`   - Total time: ${(totalTime / 1000).toFixed(2)} seconds`);
      console.log(`   - Average time per invoice: ${averageTimePerInvoice.toFixed(2)} ms`);
      console.log(`   - Throughput: ${(totalInvoices / (totalTime / 1000)).toFixed(2)} invoices/second`);

      // Performance assertions
      expect(allPromises.length).toBe(totalInvoices);
      expect(averageTimePerInvoice).toBeLessThan(500); // Less than 500ms per invoice
      expect(totalTime / 1000).toBeLessThan(60); // Complete within 60 seconds
      
      // Verify all invoices were created successfully
      const successfulCreations = allPromises.filter(response => response.status === 201);
      expect(successfulCreations.length).toBe(totalInvoices);
    });
  });

  describe('Concurrent Payment Processing Performance', () => {
    let invoiceIds: string[] = [];

    beforeAll(async () => {
      // Create invoices for payment testing
      console.log('Creating invoices for payment performance tests...');
      const invoicePromises = [];
      
      for (let i = 0; i < 200; i++) {
        const customerId = customerIds[i % customerIds.length];
        
        const invoicePromise = request(app)
          .post('/api/v1/invoices')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            customerId,
            issueDate: '2024-07-30',
            dueDate: '2024-08-29',
            currency: 'USD',
            lineItems: [
              {
                description: 'Payment Test Service',
                quantity: 1,
                unitPrice: 100.00,
                taxRate: 0.08
              }
            ]
          });
        
        invoicePromises.push(invoicePromise);
      }

      const invoiceResponses = await Promise.all(invoicePromises);
      invoiceIds = invoiceResponses.map(response => response.body.data.id);

      // Send all invoices
      const sendPromises = invoiceIds.map(invoiceId =>
        request(app)
          .post(`/api/v1/invoices/${invoiceId}/send`)
          .set('Authorization', `Bearer ${authToken}`)
      );

      await Promise.all(sendPromises);
      console.log(`✅ Created and sent ${invoiceIds.length} invoices for payment testing`);
    });

    it('should handle 200 concurrent payments within acceptable time', async () => {
      const startTime = performance.now();
      const concurrentPayments = 200;
      
      console.log(`Processing ${concurrentPayments} concurrent payments...`);

      const paymentPromises = invoiceIds.slice(0, concurrentPayments).map((invoiceId, index) =>
        request(app)
          .post('/api/v1/payments')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            invoiceId,
            amount: 108.00, // 100 + 8 tax
            currency: 'USD',
            paymentMethod: {
              type: 'CREDIT_CARD',
              token: `tok_test_${index}_${Math.random().toString(36).substr(2, 9)}`
            },
            description: `Concurrent payment test ${index + 1}`
          })
      );

      const paymentResults = await Promise.allSettled(paymentPromises);
      const endTime = performance.now();
      const totalTime = endTime - startTime;

      const successfulPayments = paymentResults.filter(
        result => result.status === 'fulfilled' && result.value.status === 201
      );
      const failedPayments = paymentResults.filter(
        result => result.status === 'rejected' || 
        (result.status === 'fulfilled' && result.value.status !== 201)
      );

      console.log(`📊 Concurrent Payment Performance Results:`);
      console.log(`   - Total payments attempted: ${concurrentPayments}`);
      console.log(`   - Successful payments: ${successfulPayments.length}`);
      console.log(`   - Failed payments: ${failedPayments.length}`);
      console.log(`   - Total time: ${(totalTime / 1000).toFixed(2)} seconds`);
      console.log(`   - Average time per payment: ${(totalTime / concurrentPayments).toFixed(2)} ms`);
      console.log(`   - Success rate: ${((successfulPayments.length / concurrentPayments) * 100).toFixed(2)}%`);

      // Performance assertions
      expect(successfulPayments.length).toBeGreaterThan(concurrentPayments * 0.95); // 95% success rate
      expect(totalTime / 1000).toBeLessThan(30); // Complete within 30 seconds
      expect(failedPayments.length).toBeLessThan(concurrentPayments * 0.05); // Less than 5% failures
    });
  });

  describe('Database Query Performance', () => {
    it('should handle large customer list queries efficiently', async () => {
      const startTime = performance.now();
      
      // Test pagination performance with large dataset
      const pageSize = 50;
      const totalPages = 10;
      const queryPromises = [];

      for (let page = 1; page <= totalPages; page++) {
        const queryPromise = request(app)
          .get(`/api/v1/customers?page=${page}&limit=${pageSize}`)
          .set('Authorization', `Bearer ${authToken}`);
        
        queryPromises.push(queryPromise);
      }

      const queryResults = await Promise.all(queryPromises);
      const endTime = performance.now();
      const totalTime = endTime - startTime;

      console.log(`📊 Database Query Performance Results:`);
      console.log(`   - Total queries: ${totalPages}`);
      console.log(`   - Page size: ${pageSize}`);
      console.log(`   - Total time: ${(totalTime / 1000).toFixed(2)} seconds`);
      console.log(`   - Average time per query: ${(totalTime / totalPages).toFixed(2)} ms`);

      // Performance assertions
      expect(queryResults.every(result => result.status === 200)).toBe(true);
      expect(totalTime / totalPages).toBeLessThan(200); // Less than 200ms per query
    });

    it('should handle complex analytics queries efficiently', async () => {
      const startTime = performance.now();
      
      // Test multiple analytics queries
      const analyticsQueries = [
        '/api/v1/analytics/dashboard',
        '/api/v1/analytics/status-summary',
        '/api/v1/analytics/sales-performance',
        '/api/v1/analytics/customer-behavior',
        '/api/v1/analytics/cash-flow-forecast?days=90'
      ];

      const analyticsPromises = analyticsQueries.map(query =>
        request(app)
          .get(query)
          .set('Authorization', `Bearer ${authToken}`)
      );

      const analyticsResults = await Promise.all(analyticsPromises);
      const endTime = performance.now();
      const totalTime = endTime - startTime;

      console.log(`📊 Analytics Query Performance Results:`);
      console.log(`   - Total analytics queries: ${analyticsQueries.length}`);
      console.log(`   - Total time: ${(totalTime / 1000).toFixed(2)} seconds`);
      console.log(`   - Average time per query: ${(totalTime / analyticsQueries.length).toFixed(2)} ms`);

      // Performance assertions
      expect(analyticsResults.every(result => result.status === 200)).toBe(true);
      expect(totalTime / analyticsQueries.length).toBeLessThan(1000); // Less than 1 second per analytics query
    });
  });

  describe('PDF Generation Performance', () => {
    let testInvoiceIds: string[] = [];

    beforeAll(async () => {
      // Create invoices with varying complexity for PDF testing
      const pdfTestPromises = [];
      
      for (let i = 0; i < 50; i++) {
        const customerId = customerIds[i % customerIds.length];
        const lineItemCount = Math.floor(Math.random() * 10) + 1; // 1-10 line items
        
        const lineItems = [];
        for (let j = 0; j < lineItemCount; j++) {
          lineItems.push({
            description: `PDF Test Service ${j + 1} - ${Math.random().toString(36).substr(2, 20)}`,
            quantity: Math.floor(Math.random() * 5) + 1,
            unitPrice: Math.floor(Math.random() * 500) + 50,
            taxRate: 0.08
          });
        }

        const invoicePromise = request(app)
          .post('/api/v1/invoices')
          .set('Authorization', `Bearer ${authToken}`)
          .send({
            customerId,
            issueDate: '2024-07-30',
            dueDate: '2024-08-29',
            currency: 'USD',
            notes: `PDF performance test invoice with ${lineItemCount} line items`,
            lineItems
          });
        
        pdfTestPromises.push(invoicePromise);
      }

      const pdfInvoiceResponses = await Promise.all(pdfTestPromises);
      testInvoiceIds = pdfInvoiceResponses.map(response => response.body.data.id);
    });

    it('should generate PDFs for 50 invoices within acceptable time', async () => {
      const startTime = performance.now();
      const batchSize = 10;
      const batches = Math.ceil(testInvoiceIds.length / batchSize);
      
      console.log(`Generating PDFs for ${testInvoiceIds.length} invoices in ${batches} batches...`);

      const allResults = [];
      
      for (let batch = 0; batch < batches; batch++) {
        const batchStart = batch * batchSize;
        const batchEnd = Math.min(batchStart + batchSize, testInvoiceIds.length);
        const batchInvoiceIds = testInvoiceIds.slice(batchStart, batchEnd);
        
        const batchPromises = batchInvoiceIds.map(invoiceId =>
          request(app)
            .get(`/api/v1/invoices/${invoiceId}/pdf`)
            .set('Authorization', `Bearer ${authToken}`)
        );

        const batchResults = await Promise.all(batchPromises);
        allResults.push(...batchResults);
        
        console.log(`✅ Completed PDF batch ${batch + 1}/${batches}`);
      }

      const endTime = performance.now();
      const totalTime = endTime - startTime;
      const averageTimePerPdf = totalTime / testInvoiceIds.length;

      console.log(`📊 PDF Generation Performance Results:`);
      console.log(`   - Total PDFs generated: ${allResults.length}`);
      console.log(`   - Total time: ${(totalTime / 1000).toFixed(2)} seconds`);
      console.log(`   - Average time per PDF: ${averageTimePerPdf.toFixed(2)} ms`);
      console.log(`   - Throughput: ${(testInvoiceIds.length / (totalTime / 1000)).toFixed(2)} PDFs/second`);

      // Performance assertions
      expect(allResults.length).toBe(testInvoiceIds.length);
      expect(allResults.every(result => result.status === 200)).toBe(true);
      expect(averageTimePerPdf).toBeLessThan(2000); // Less than 2 seconds per PDF
      expect(totalTime / 1000).toBeLessThan(60); // Complete within 60 seconds
      
      // Verify PDF content
      allResults.forEach(result => {
        expect(result.headers['content-type']).toBe('application/pdf');
        expect(result.body.length).toBeGreaterThan(1000); // PDF should have reasonable size
      });
    });
  });

  describe('Memory and Resource Usage', () => {
    it('should maintain stable memory usage during high load', async () => {
      const initialMemory = process.memoryUsage();
      console.log(`Initial memory usage: ${JSON.stringify(initialMemory, null, 2)}`);

      // Simulate high load with multiple operations
      const operations = [];
      
      // Customer operations
      for (let i = 0; i < 100; i++) {
        operations.push(
          request(app)
            .get('/api/v1/customers?page=1&limit=20')
            .set('Authorization', `Bearer ${authToken}`)
        );
      }

      // Invoice operations
      for (let i = 0; i < 50; i++) {
        const customerId = customerIds[i % customerIds.length];
        operations.push(
          request(app)
            .post('/api/v1/invoices')
            .set('Authorization', `Bearer ${authToken}`)
            .send({
              customerId,
              lineItems: [
                {
                  description: 'Memory test service',
                  quantity: 1,
                  unitPrice: 100.00,
                  taxRate: 0.08
                }
              ]
            })
        );
      }

      // Analytics operations
      for (let i = 0; i < 25; i++) {
        operations.push(
          request(app)
            .get('/api/v1/analytics/dashboard')
            .set('Authorization', `Bearer ${authToken}`)
        );
      }

      await Promise.all(operations);

      const finalMemory = process.memoryUsage();
      console.log(`Final memory usage: ${JSON.stringify(finalMemory, null, 2)}`);

      const memoryIncrease = finalMemory.heapUsed - initialMemory.heapUsed;
      const memoryIncreasePercent = (memoryIncrease / initialMemory.heapUsed) * 100;

      console.log(`📊 Memory Usage Results:`);
      console.log(`   - Memory increase: ${(memoryIncrease / 1024 / 1024).toFixed(2)} MB`);
      console.log(`   - Memory increase percentage: ${memoryIncreasePercent.toFixed(2)}%`);

      // Memory usage should not increase dramatically
      expect(memoryIncreasePercent).toBeLessThan(50); // Less than 50% increase
    });
  });
});
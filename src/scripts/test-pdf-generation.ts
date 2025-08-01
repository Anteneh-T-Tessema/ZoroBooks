import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { Invoice } from '../models/Invoice';
import { InvoiceTemplate } from '../models/InvoiceTemplate';
import { PdfGenerationService } from '../services/PdfGenerationService';
import { TemplateService } from '../services/TemplateService';
import { v4 as uuidv4 } from 'uuid';
import * as fs from 'fs/promises';

async function testPdfGeneration() {
  console.log('🚀 Starting PDF Generation System Test...');
  
  let orm: MikroORM;
  let pdfService: PdfGenerationService;
  
  try {
    // Initialize ORM
    orm = await MikroORM.init(config);
    const em = orm.em.fork();
    
    console.log('✅ Database connection established');
    
    // Initialize services
    pdfService = new PdfGenerationService(em);
    const templateService = new TemplateService(em);
    
    // Clean up any existing test data
    await em.nativeDelete('Invoice', { invoiceNumber: { $like: 'PDF-TEST%' } });
    await em.nativeDelete('Customer', { customerNumber: { $like: 'PDF-CUST%' } });
    await em.nativeDelete('InvoiceTemplate', { name: { $like: 'PDF Test%' } });
    await em.nativeDelete('Organization', { name: 'PDF Test Organization' });
    
    // Create test organization
    const organization = em.create(Organization, {
      id: uuidv4(),
      name: 'PDF Test Organization',
      created_at: new Date(),
      updated_at: new Date()
    });
    
    // Create test customer
    const customer = em.create(Customer, {
      organization,
      customerNumber: 'PDF-CUST-001',
      contactName: 'PDF Test Customer',
      email: 'pdf-test@example.com',
      billingAddress: {
        street1: '123 PDF Test Street',
        city: 'PDF City',
        state: 'PC',
        postalCode: '12345',
        country: 'US'
      }
    });
    
    await em.persistAndFlush([organization, customer]);
    console.log('✅ Test data created');
    
    // Test 1: Create default templates
    console.log('\n📝 Test 1: Create default templates');
    const templates = await templateService.createDefaultTemplates(organization.id);
    
    if (templates.length > 0) {
      console.log('✅ Default templates created');
      console.log(`   Created ${templates.length} templates`);
    } else {
      console.log('❌ No templates created');
      return;
    }
    
    const defaultTemplate = templates.find(t => t.isDefault) || templates[0];
    
    // Test 2: Create test invoice
    console.log('\n📄 Test 2: Create test invoice');
    const invoice = em.create(Invoice, {
      organization,
      customer,
      template: defaultTemplate,
      invoiceNumber: 'PDF-TEST-001',
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      subtotal: 1000.00,
      taxAmount: 100.00,
      total: 1100.00,
      currency: 'USD',
      paymentTerms: 'Net 30',
      notes: 'This is a test invoice for PDF generation'
    });
    
    await em.persistAndFlush(invoice);
    console.log('✅ Test invoice created');
    console.log(`   Invoice Number: ${invoice.invoiceNumber}`);
    console.log(`   Total: ${invoice.currency} ${invoice.total}`);
    
    // Test 3: PDF Service Health Check
    console.log('\n🏥 Test 3: PDF Service Health Check');
    const healthCheck = await pdfService.healthCheck();
    
    if (healthCheck.status === 'healthy') {
      console.log('✅ PDF service is healthy');
      console.log(`   Browser ready: ${healthCheck.details.browserReady}`);
      console.log(`   Test PDF size: ${healthCheck.details.testPdfSize} bytes`);
    } else {
      console.log('❌ PDF service is unhealthy');
      console.log(`   Error: ${healthCheck.details.error}`);
      return;
    }
    
    // Test 4: Generate PDF for invoice
    console.log('\n🖨️  Test 4: Generate PDF for invoice');
    const pdfResult = await pdfService.generateInvoicePdf(invoice.id);
    
    if (pdfResult.success) {
      console.log('✅ PDF generated successfully');
      console.log(`   File path: ${pdfResult.filePath}`);
      console.log(`   File size: ${pdfResult.fileSize} bytes`);
      console.log(`   Generation time: ${pdfResult.generationTime}ms`);
      
      // Verify PDF file exists
      if (pdfResult.pdfBuffer) {
        console.log(`   PDF buffer size: ${pdfResult.pdfBuffer.length} bytes`);
        console.log(`   PDF starts with: ${pdfResult.pdfBuffer.toString('ascii', 0, 10)}`);
      }
    } else {
      console.log('❌ PDF generation failed');
      console.log(`   Error: ${pdfResult.error}`);
      return;
    }
    
    // Test 5: Generate PDF with custom options
    console.log('\n⚙️  Test 5: Generate PDF with custom options');
    const customPdfResult = await pdfService.generateInvoicePdf(invoice.id, undefined, {
      format: 'Letter',
      orientation: 'portrait',
      margin: {
        top: '25mm',
        right: '20mm',
        bottom: '25mm',
        left: '20mm'
      },
      printBackground: true,
      scale: 0.9
    });
    
    if (customPdfResult.success) {
      console.log('✅ Custom PDF generated successfully');
      console.log(`   File size: ${customPdfResult.fileSize} bytes`);
      console.log(`   Generation time: ${customPdfResult.generationTime}ms`);
    } else {
      console.log('❌ Custom PDF generation failed');
      console.log(`   Error: ${customPdfResult.error}`);
    }
    
    // Test 6: Generate PDF from template with custom data
    console.log('\n🎨 Test 6: Generate PDF from template with custom data');
    const customData = {
      invoice: {
        id: uuidv4(),
        number: 'CUSTOM-001',
        date: new Date().toLocaleDateString(),
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString(),
        status: 'DRAFT',
        subtotal: 2000.00,
        taxAmount: 200.00,
        total: 2200.00,
        currency: 'USD',
        paymentTerms: 'Net 15',
        notes: 'Custom invoice data for testing'
      },
      customer: {
        id: uuidv4(),
        name: 'Custom Test Customer Inc.',
        email: 'custom@example.com',
        phone: '555-0123',
        address: {
          street1: '456 Custom Avenue',
          street2: 'Suite 789',
          city: 'Custom City',
          state: 'CC',
          postalCode: '67890',
          country: 'US'
        }
      },
      company: {
        name: 'PDF Test Company',
        address: '789 Company Boulevard\nBusiness District, BD 54321',
        phone: '555-0456',
        email: 'info@pdftestcompany.com',
        website: 'www.pdftestcompany.com',
        taxId: 'TAX-123456789'
      },
      lineItems: [
        {
          description: 'Premium Consulting Services',
          quantity: 20,
          unitPrice: 75.00,
          total: 1500.00,
          taxRate: 0.1,
          taxAmount: 150.00
        },
        {
          description: 'Software Development',
          quantity: 10,
          unitPrice: 50.00,
          total: 500.00,
          taxRate: 0.1,
          taxAmount: 50.00
        }
      ]
    };
    
    const templatePdfResult = await pdfService.generatePdfFromTemplate(
      defaultTemplate.id,
      customData
    );
    
    if (templatePdfResult.success) {
      console.log('✅ Template PDF generated successfully');
      console.log(`   File size: ${templatePdfResult.fileSize} bytes`);
      console.log(`   Generation time: ${templatePdfResult.generationTime}ms`);
    } else {
      console.log('❌ Template PDF generation failed');
      console.log(`   Error: ${templatePdfResult.error}`);
    }
    
    // Test 7: Batch PDF generation
    console.log('\n📦 Test 7: Batch PDF generation');
    
    // Create additional test invoices
    const additionalInvoices = [];
    for (let i = 2; i <= 3; i++) {
      const additionalInvoice = em.create(Invoice, {
        organization,
        customer,
        template: defaultTemplate,
        invoiceNumber: `PDF-TEST-00${i}`,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        subtotal: 500.00 * i,
        taxAmount: 50.00 * i,
        total: 550.00 * i,
        currency: 'USD',
        paymentTerms: 'Net 30'
      });
      additionalInvoices.push(additionalInvoice);
    }
    
    await em.persistAndFlush(additionalInvoices);
    
    const batchInvoiceIds = [invoice.id, ...additionalInvoices.map(inv => inv.id)];
    const batchResults = await pdfService.batchGeneratePdfs(batchInvoiceIds);
    
    const successfulBatch = batchResults.filter(r => r.result.success);
    const failedBatch = batchResults.filter(r => !r.result.success);
    
    console.log('✅ Batch PDF generation completed');
    console.log(`   Total invoices: ${batchResults.length}`);
    console.log(`   Successful: ${successfulBatch.length}`);
    console.log(`   Failed: ${failedBatch.length}`);
    
    if (successfulBatch.length > 0) {
      const avgGenerationTime = successfulBatch.reduce((sum, r) => sum + (r.result.generationTime || 0), 0) / successfulBatch.length;
      const avgFileSize = successfulBatch.reduce((sum, r) => sum + (r.result.fileSize || 0), 0) / successfulBatch.length;
      
      console.log(`   Average generation time: ${avgGenerationTime.toFixed(2)}ms`);
      console.log(`   Average file size: ${avgFileSize.toFixed(0)} bytes`);
    }
    
    // Test 8: PDF optimization for email
    console.log('\n📧 Test 8: PDF optimization for email');
    if (pdfResult.pdfBuffer) {
      const optimizedPdf = await pdfService.optimizePdfForEmail(pdfResult.pdfBuffer);
      console.log('✅ PDF optimized for email');
      console.log(`   Original size: ${pdfResult.pdfBuffer.length} bytes`);
      console.log(`   Optimized size: ${optimizedPdf.length} bytes`);
      console.log(`   Size reduction: ${((pdfResult.pdfBuffer.length - optimizedPdf.length) / pdfResult.pdfBuffer.length * 100).toFixed(2)}%`);
    }
    
    // Test 9: PDF statistics
    console.log('\n📊 Test 9: PDF statistics');
    const statistics = await pdfService.getPdfStatistics(organization.id);
    
    console.log('✅ PDF statistics retrieved');
    console.log(`   Total PDFs generated: ${statistics.totalPdfsGenerated}`);
    console.log(`   Average generation time: ${statistics.averageGenerationTime}ms`);
    console.log(`   Average file size: ${statistics.averageFileSize} bytes`);
    console.log(`   Most used template: ${statistics.mostUsedTemplate || 'N/A'}`);
    
    console.log('\n🎉 All PDF Generation tests completed successfully!');
    
  } catch (error) {
    console.error('❌ Test failed with error:', error);
  } finally {
    // Cleanup
    if (pdfService) {
      await pdfService.cleanup();
      console.log('✅ PDF service cleaned up');
    }
    
    if (orm) {
      await orm.close();
      console.log('✅ Database connection closed');
    }
  }
}

// Run the test
testPdfGeneration().catch(console.error);
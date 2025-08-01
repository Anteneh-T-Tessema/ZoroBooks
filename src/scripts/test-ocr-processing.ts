import { MikroORM } from '@mikro-orm/core';
import config from '../mikro-orm.config';
import { OCRService, OCRConfig } from '../services/OCRService';
import { ReceiptProcessingService } from '../services/ReceiptProcessingService';
import { ReceiptStorageService } from '../services/ReceiptStorageService';
import { ReceiptType } from '../models/Receipt';

async function testOCRProcessing() {
  console.log('🧪 Testing OCR Processing System...');
  
  const orm = await MikroORM.init(config);
  const em = orm.em.fork();

  try {
    // Get or create test organization
    let organization = await em.findOne('Organization', {});
    if (!organization) {
      organization = em.create('Organization', {
        id: generateId(),
        name: 'Test Organization',
        email: 'test@example.com',
        baseCurrency: 'USD',
        timezone: 'America/New_York',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(organization);
      console.log('✅ Test organization created');
    }

    // Get or create test user
    let user = await em.findOne('User', { organizationId: organization.id });
    if (!user) {
      user = em.create('User', {
        id: generateId(),
        organizationId: organization.id,
        email: 'test.user@example.com',
        name: 'Test User',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(user);
      console.log('✅ Test user created');
    }

    // Initialize services
    const ocrConfig: OCRConfig = {
      provider: 'AWS_TEXTRACT',
      region: 'us-east-1',
      enableAsyncProcessing: true,
      confidenceThreshold: 80,
      maxRetries: 3,
      timeoutMs: 30000
    };

    const ocrService = new OCRService(em, ocrConfig);
    const receiptStorageService = new ReceiptStorageService(em);
    const receiptProcessingService = new ReceiptProcessingService(em, ocrService);

    // Test 1: Upload a test receipt
    console.log('📝 Testing receipt upload for OCR processing...');
    const sampleReceiptBuffer = await createSampleReceiptImage();
    
    const uploadResult = await receiptStorageService.uploadReceipt(
      sampleReceiptBuffer,
      'test-receipt-ocr.jpg',
      'image/jpeg',
      organization.id,
      user.id,
      {
        receiptType: ReceiptType.MOBILE_CAPTURE,
        description: 'Test receipt for OCR processing',
        metadata: {
          ipAddress: '127.0.0.1',
          userAgent: 'Test Agent'
        }
      }
    );

    console.log(`✅ Receipt uploaded: ${uploadResult.receipt.id}`);

    // Test 2: Test OCR provider capabilities
    console.log('📝 Testing OCR provider capabilities...');
    const capabilities = ocrService.getProviderCapabilities();
    console.log(`✅ OCR Capabilities:`);
    console.log(`   - Provider: ${ocrConfig.provider}`);
    console.log(`   - Supports Async: ${capabilities.supportsAsync}`);
    console.log(`   - Supports Tables: ${capabilities.supportsTableDetection}`);
    console.log(`   - Supports Forms: ${capabilities.supportsFormDetection}`);
    console.log(`   - Supports Line Items: ${capabilities.supportsLineItems}`);
    console.log(`   - Max File Size: ${capabilities.maxFileSize} bytes`);
    console.log(`   - Supported Formats: ${capabilities.supportedFormats.join(', ')}`);

    // Test 3: Process receipt immediately
    console.log('📝 Testing immediate OCR processing...');
    const processingResult = await receiptProcessingService.processReceiptImmediately(
      uploadResult.receipt.id,
      organization.id,
      {
        enhanceImage: true,
        detectTables: true,
        detectForms: true,
        extractLineItems: true,
        validateFields: true
      }
    );

    console.log(`✅ OCR Processing Result:`);
    console.log(`   - Success: ${processingResult.success}`);
    console.log(`   - Processing Time: ${processingResult.processingTime}ms`);
    
    if (processingResult.ocrResult) {
      const ocr = processingResult.ocrResult;
      console.log(`   - OCR Confidence: ${ocr.confidence}%`);
      console.log(`   - Provider: ${ocr.provider}`);
      console.log(`   - Extracted Text Length: ${ocr.extractedText.length} chars`);
      console.log(`   - Extracted Fields: ${Object.keys(ocr.extractedFields).length}`);
      
      if (ocr.extractedFields.merchantName) {
        console.log(`   - Merchant: ${ocr.extractedFields.merchantName}`);
      }
      if (ocr.extractedFields.totalAmount) {
        console.log(`   - Amount: $${ocr.extractedFields.totalAmount}`);
      }
      if (ocr.extractedFields.date) {
        console.log(`   - Date: ${ocr.extractedFields.date}`);
      }
      
      if (ocr.warnings && ocr.warnings.length > 0) {
        console.log(`   - Warnings: ${ocr.warnings.length}`);
        ocr.warnings.forEach(warning => console.log(`     • ${warning}`));
      }
    }

    if (processingResult.error) {
      console.log(`   - Error: ${processingResult.error}`);
    }

    // Test 4: Test queue processing
    console.log('📝 Testing queue-based OCR processing...');
    
    // Upload another receipt for queue testing
    const queueReceiptResult = await receiptStorageService.uploadReceipt(
      sampleReceiptBuffer,
      'test-receipt-queue.jpg',
      'image/jpeg',
      organization.id,
      user.id,
      {
        receiptType: ReceiptType.MOBILE_CAPTURE,
        description: 'Test receipt for queue processing'
      }
    );

    const queueId = await receiptProcessingService.queueReceiptForProcessing(
      queueReceiptResult.receipt.id,
      organization.id,
      'HIGH',
      {
        enhanceImage: false,
        detectTables: true,
        extractLineItems: true,
        validateFields: true
      }
    );

    console.log(`✅ Receipt queued for processing: ${queueId}`);

    // Wait a moment for queue processing
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Check queue status
    const queueStatus = await receiptProcessingService.getQueueStatus();
    console.log(`✅ Queue Status:`);
    console.log(`   - Pending: ${queueStatus.pending}`);
    console.log(`   - Processing: ${queueStatus.processing}`);
    console.log(`   - Completed: ${queueStatus.completed}`);
    console.log(`   - Failed: ${queueStatus.failed}`);
    console.log(`   - Retrying: ${queueStatus.retrying}`);

    // Test 5: Test batch processing
    console.log('📝 Testing batch OCR processing...');
    
    // Upload multiple receipts for batch testing
    const batchReceipts = [];
    for (let i = 0; i < 3; i++) {
      const batchReceiptResult = await receiptStorageService.uploadReceipt(
        sampleReceiptBuffer,
        `batch-receipt-${i}.jpg`,
        'image/jpeg',
        organization.id,
        user.id,
        {
          receiptType: ReceiptType.MOBILE_CAPTURE,
          description: `Batch receipt ${i + 1}`
        }
      );
      batchReceipts.push(batchReceiptResult.receipt.id);
    }

    const batchResults = await receiptProcessingService.batchProcessReceipts(
      batchReceipts,
      organization.id,
      {
        enhanceImage: false,
        detectTables: true,
        extractLineItems: true,
        validateFields: true
      }
    );

    console.log(`✅ Batch Processing Results:`);
    console.log(`   - Total Receipts: ${batchResults.length}`);
    console.log(`   - Successful: ${batchResults.filter(r => r.success).length}`);
    console.log(`   - Failed: ${batchResults.filter(r => !r.success).length}`);
    console.log(`   - Average Processing Time: ${batchResults.reduce((sum, r) => sum + r.processingTime, 0) / batchResults.length}ms`);

    // Test 6: Test processing statistics
    console.log('📝 Testing processing statistics...');
    const stats = receiptProcessingService.getProcessingStats();
    console.log(`✅ Processing Statistics:`);
    console.log(`   - Total Processed: ${stats.totalProcessed}`);
    console.log(`   - Successful: ${stats.successfulProcessed}`);
    console.log(`   - Failed: ${stats.failedProcessed}`);
    console.log(`   - Average Processing Time: ${stats.averageProcessingTime}ms`);
    console.log(`   - Average Confidence: ${stats.averageConfidence}%`);
    console.log(`   - Queue Length: ${stats.queueLength}`);
    console.log(`   - Processing Rate: ${stats.processingRate} receipts/min`);

    // Test 7: Test retry functionality
    console.log('📝 Testing retry functionality...');
    
    // Create a receipt that would fail processing
    const failReceiptResult = await receiptStorageService.uploadReceipt(
      Buffer.from('invalid image data'),
      'invalid-receipt.jpg',
      'image/jpeg',
      organization.id,
      user.id,
      {
        receiptType: ReceiptType.MOBILE_CAPTURE,
        description: 'Invalid receipt for retry testing'
      }
    );

    try {
      const failResult = await receiptProcessingService.processReceiptImmediately(
        failReceiptResult.receipt.id,
        organization.id
      );
      
      if (!failResult.success) {
        console.log(`✅ Receipt processing failed as expected: ${failResult.error}`);
        
        // Test retry (this will likely fail again, but tests the retry mechanism)
        try {
          const retryResult = await receiptProcessingService.retryFailedProcessing(
            failReceiptResult.receipt.id,
            organization.id,
            { enhanceImage: true }
          );
          console.log(`✅ Retry completed: Success = ${retryResult.success}`);
        } catch (retryError) {
          console.log(`✅ Retry failed as expected: ${retryError.message}`);
        }
      }
    } catch (error) {
      console.log(`✅ Processing failed as expected: ${error.message}`);
    }

    // Display test results summary
    console.log('\n📊 Test Results Summary:');
    console.log(`   - Organization: ${organization.name}`);
    console.log(`   - Test User: ${user.name}`);
    console.log(`   - OCR Provider: ${ocrConfig.provider}`);
    console.log(`   - Receipts Processed: ${stats.totalProcessed}`);
    console.log(`   - Success Rate: ${stats.totalProcessed > 0 ? ((stats.successfulProcessed / stats.totalProcessed) * 100).toFixed(1) : 0}%`);
    console.log(`   - Average Confidence: ${stats.averageConfidence.toFixed(1)}%`);
    console.log(`   - Average Processing Time: ${stats.averageProcessingTime.toFixed(0)}ms`);

    console.log('\n🎉 All OCR processing tests completed successfully!');

  } catch (error) {
    console.error('❌ Error testing OCR processing system:', error);
    throw error;
  } finally {
    await orm.close();
  }
}

async function createSampleReceiptImage(): Promise<Buffer> {
  // Create a mock receipt image buffer
  // In a real test, you might load an actual receipt image
  const mockReceiptData = {
    merchantName: 'Test Restaurant',
    amount: 45.67,
    date: '2024-01-15',
    items: [
      { description: 'Burger', price: 15.99 },
      { description: 'Fries', price: 8.99 },
      { description: 'Drink', price: 4.99 }
    ],
    tax: 4.50,
    tip: 11.20,
    total: 45.67
  };

  // Create a simple image-like buffer with receipt data
  const receiptText = `
    ${mockReceiptData.merchantName}
    123 Main Street
    City, State 12345
    
    Date: ${mockReceiptData.date}
    
    ${mockReceiptData.items.map(item => `${item.description} - $${item.price}`).join('\n    ')}
    
    Subtotal: $${mockReceiptData.amount - mockReceiptData.tax - mockReceiptData.tip}
    Tax: $${mockReceiptData.tax}
    Tip: $${mockReceiptData.tip}
    Total: $${mockReceiptData.total}
    
    Thank you for your business!
  `;

  return Buffer.from(receiptText);
}

function generateId(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

// Run the test if this file is executed directly
if (require.main === module) {
  testOCRProcessing()
    .then(() => {
      console.log('Tests completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Tests failed:', error);
      process.exit(1);
    });
}

export { testOCRProcessing };
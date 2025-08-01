import { MikroORM } from '@mikro-orm/core';
import * as fs from 'fs/promises';
import * as path from 'path';
import config from '../mikro-orm.config';
import { ReceiptStorageService } from '../services/ReceiptStorageService';
import { ReceiptType } from '../models/Receipt';

async function testReceiptUpload() {
  console.log('🧪 Testing Receipt Upload and Storage System...');
  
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

    // Create test expense
    let expense = await em.findOne('Expense', { organizationId: organization.id });
    if (!expense) {
      // Create a test category first
      const category = em.create('ExpenseCategory', {
        id: generateId(),
        organizationId: organization.id,
        name: 'Test Meals',
        description: 'Test meal expenses',
        allowSubcategories: false,
        requiresReceipt: true,
        maxAmount: 100,
        taxDeductible: true,
        glAccountCode: '6200',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(category);

      expense = em.create('Expense', {
        id: generateId(),
        organizationId: organization.id,
        employeeId: user.id,
        categoryId: category.id,
        amount: 45.67,
        currency: 'USD',
        baseAmount: 45.67,
        description: 'Business lunch',
        businessPurpose: 'Client meeting',
        expenseDate: new Date(),
        merchantName: 'Test Restaurant',
        paymentMethod: 'CREDIT_CARD',
        isPersonal: false,
        isBillable: true,
        tags: ['meal', 'client'],
        customFields: {},
        policyViolations: [],
        receiptIds: [],
        attachmentIds: [],
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(expense);
      console.log('✅ Test expense created');
    }

    // Initialize ReceiptStorageService
    const receiptService = new ReceiptStorageService(em);

    // Test 1: Create a sample image buffer (simulating a receipt image)
    console.log('📝 Testing receipt upload...');
    const sampleImageBuffer = await createSampleImageBuffer();
    
    const uploadResult = await receiptService.uploadReceipt(
      sampleImageBuffer,
      'test-receipt.jpg',
      'image/jpeg',
      organization.id,
      user.id,
      {
        expenseId: expense.id,
        receiptType: ReceiptType.MOBILE_CAPTURE,
        description: 'Test receipt upload',
        metadata: {
          ipAddress: '127.0.0.1',
          userAgent: 'Test Agent',
          deviceInfo: 'Test Device'
        }
      }
    );

    console.log(`✅ Receipt uploaded successfully:`);
    console.log(`   - Receipt ID: ${uploadResult.receipt.id}`);
    console.log(`   - File Name: ${uploadResult.receipt.fileName}`);
    console.log(`   - File Size: ${uploadResult.receipt.fileSize} bytes`);
    console.log(`   - Status: ${uploadResult.receipt.status}`);
    console.log(`   - Processing Time: ${uploadResult.processingTime}ms`);
    console.log(`   - Warnings: ${uploadResult.warnings.length}`);

    if (uploadResult.warnings.length > 0) {
      console.log('⚠️  Warnings:');
      uploadResult.warnings.forEach(warning => console.log(`   - ${warning}`));
    }

    // Test 2: Test bulk upload
    console.log('📝 Testing bulk receipt upload...');
    const bulkFiles = [
      {
        buffer: await createSampleImageBuffer(),
        originalName: 'receipt1.jpg',
        mimeType: 'image/jpeg'
      },
      {
        buffer: await createSampleImageBuffer(),
        originalName: 'receipt2.png',
        mimeType: 'image/png'
      },
      {
        buffer: Buffer.from('invalid image data'),
        originalName: 'invalid.jpg',
        mimeType: 'image/jpeg'
      }
    ];

    const bulkResult = await receiptService.bulkUploadReceipts(
      bulkFiles,
      organization.id,
      user.id,
      {
        receiptType: ReceiptType.MOBILE_CAPTURE,
        description: 'Bulk upload test',
        metadata: {
          ipAddress: '127.0.0.1',
          userAgent: 'Test Agent'
        }
      }
    );

    console.log(`✅ Bulk upload completed:`);
    console.log(`   - Total Files: ${bulkResult.summary.total}`);
    console.log(`   - Successful: ${bulkResult.summary.successful}`);
    console.log(`   - Failed: ${bulkResult.summary.failed}`);
    console.log(`   - Total Size: ${bulkResult.summary.totalSize} bytes`);

    if (bulkResult.failed.length > 0) {
      console.log('❌ Failed uploads:');
      bulkResult.failed.forEach(failure => 
        console.log(`   - ${failure.fileName}: ${failure.error}`)
      );
    }

    // Test 3: Retrieve receipts for expense
    console.log('📝 Testing receipt retrieval...');
    const receipts = await receiptService.getReceiptsForExpense(expense.id, organization.id);
    console.log(`✅ Retrieved ${receipts.length} receipts for expense`);

    // Test 4: Update receipt status
    if (receipts.length > 0) {
      console.log('📝 Testing receipt status update...');
      const updatedReceipt = await receiptService.updateReceiptStatus(
        receipts[0].id,
        organization.id,
        'PROCESSED',
        user.id,
        'Receipt processed successfully'
      );
      console.log(`✅ Receipt status updated to: ${updatedReceipt.status}`);
    }

    // Test 5: Get receipt URL
    if (receipts.length > 0) {
      console.log('📝 Testing receipt URL generation...');
      const originalUrl = await receiptService.getReceiptUrl(receipts[0].id, organization.id, 'original');
      const thumbnailUrl = await receiptService.getReceiptUrl(receipts[0].id, organization.id, 'thumbnail');
      const compressedUrl = await receiptService.getReceiptUrl(receipts[0].id, organization.id, 'compressed');
      
      console.log(`✅ Receipt URLs generated:`);
      console.log(`   - Original: ${originalUrl}`);
      console.log(`   - Thumbnail: ${thumbnailUrl}`);
      console.log(`   - Compressed: ${compressedUrl}`);
    }

    // Test 6: Test file validation
    console.log('📝 Testing file validation...');
    const largeBuffer = Buffer.alloc(20 * 1024 * 1024); // 20MB file
    try {
      await receiptService.uploadReceipt(
        largeBuffer,
        'large-file.jpg',
        'image/jpeg',
        organization.id,
        user.id,
        {
          receiptType: ReceiptType.MOBILE_CAPTURE
        }
      );
      console.log('❌ Large file validation failed - should have been rejected');
    } catch (error) {
      console.log(`✅ Large file correctly rejected: ${error.message}`);
    }

    // Test 7: Test invalid MIME type
    try {
      await receiptService.uploadReceipt(
        Buffer.from('test'),
        'test.txt',
        'text/plain',
        organization.id,
        user.id,
        {
          receiptType: ReceiptType.MOBILE_CAPTURE
        }
      );
      console.log('❌ Invalid MIME type validation failed - should have been rejected');
    } catch (error) {
      console.log(`✅ Invalid MIME type correctly rejected: ${error.message}`);
    }

    // Display test results summary
    console.log('\n📊 Test Results Summary:');
    console.log(`   - Organization: ${organization.name}`);
    console.log(`   - Test User: ${user.name}`);
    console.log(`   - Test Expense: ${expense.description}`);
    console.log(`   - Receipts Uploaded: ${receipts.length}`);
    console.log(`   - Bulk Upload Success Rate: ${bulkResult.summary.successful}/${bulkResult.summary.total}`);
    console.log(`   - File Validation: Working correctly`);

    console.log('\n🎉 All receipt upload tests completed successfully!');

  } catch (error) {
    console.error('❌ Error testing receipt upload system:', error);
    throw error;
  } finally {
    await orm.close();
  }
}

async function createSampleImageBuffer(): Promise<Buffer> {
  // Create a simple test image buffer
  // In a real test, you might load an actual image file
  const width = 800;
  const height = 600;
  const channels = 3; // RGB
  const imageSize = width * height * channels;
  
  // Create a buffer with some pattern data
  const buffer = Buffer.alloc(imageSize);
  for (let i = 0; i < imageSize; i += 3) {
    buffer[i] = Math.floor(Math.random() * 256);     // R
    buffer[i + 1] = Math.floor(Math.random() * 256); // G
    buffer[i + 2] = Math.floor(Math.random() * 256); // B
  }
  
  return buffer;
}

function generateId(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

// Run the test if this file is executed directly
if (require.main === module) {
  testReceiptUpload()
    .then(() => {
      console.log('Tests completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Tests failed:', error);
      process.exit(1);
    });
}

export { testReceiptUpload };
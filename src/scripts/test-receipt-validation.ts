import { MikroORM } from '@mikro-orm/core';
import config from '../mikro-orm.config';
import { ReceiptValidationService } from '../services/ReceiptValidationService';
import { ReceiptCorrectionService } from '../services/ReceiptCorrectionService';
import { ReceiptStorageService } from '../services/ReceiptStorageService';
import { ReceiptType } from '../models/Receipt';
import { ExtractedReceiptFields } from '../services/OCRService';

async function testReceiptValidation() {
  console.log('🧪 Testing Receipt Validation and Correction System...');
  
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
    const validationService = new ReceiptValidationService(em);
    const correctionService = new ReceiptCorrectionService(em);
    const receiptStorageService = new ReceiptStorageService(em);

    // Test 1: Upload and create a receipt with OCR data
    console.log('📝 Testing receipt upload with mock OCR data...');
    const sampleReceiptBuffer = Buffer.from('mock receipt image data');
    
    const uploadResult = await receiptStorageService.uploadReceipt(
      sampleReceiptBuffer,
      'test-receipt-validation.jpg',
      'image/jpeg',
      organization.id,
      user.id,
      {
        receiptType: ReceiptType.MOBILE_CAPTURE,
        description: 'Test receipt for validation'
      }
    );

    // Add mock OCR data to the receipt
    const mockOCRData: ExtractedReceiptFields = {
      merchantName: 'STARBUCKS COFFEE #1234',
      merchantAddress: '123 Main St, Seattle, WA',
      merchantPhone: '(555) 123-4567',
      amount: 15.50,
      currency: 'USD',
      date: new Date('2024-01-15'),
      taxAmount: 1.25,
      tipAmount: 3.00,
      totalAmount: 19.75,
      paymentMethod: 'CREDIT_CARD',
      receiptNumber: 'RCP123456',
      items: [
        { description: 'Grande Latte', quantity: 1, unitPrice: 5.50, totalPrice: 5.50 },
        { description: 'Blueberry Muffin', quantity: 2, unitPrice: 5.00, totalPrice: 10.00 }
      ],
      confidence: {
        merchantName: 95,
        amount: 90,
        date: 88,
        overall: 91
      }
    };

    uploadResult.receipt.ocrData = {
      confidence: 91,
      extractedText: 'STARBUCKS COFFEE #1234\n123 Main St, Seattle, WA\nGrande Latte $5.50\nBlueberry Muffin x2 $10.00\nSubtotal: $15.50\nTax: $1.25\nTip: $3.00\nTotal: $19.75',
      extractedFields: mockOCRData,
      processingTime: 2500,
      ocrProvider: 'AWS_TEXTRACT'
    };

    await em.persistAndFlush(uploadResult.receipt);
    console.log(`✅ Receipt created with OCR data: ${uploadResult.receipt.id}`);

    // Test 2: Validate receipt data
    console.log('📝 Testing receipt validation...');
    const validationResult = await validationService.validateReceiptData(
      uploadResult.receipt,
      mockOCRData,
      organization.id
    );

    console.log(`✅ Validation Result:`);
    console.log(`   - Is Valid: ${validationResult.isValid}`);
    console.log(`   - Score: ${validationResult.score}/100`);
    console.log(`   - Confidence: ${validationResult.confidence}%`);
    console.log(`   - Errors: ${validationResult.errors.length}`);
    console.log(`   - Warnings: ${validationResult.warnings.length}`);
    console.log(`   - Suggestions: ${validationResult.suggestions.length}`);

    if (validationResult.errors.length > 0) {
      console.log('   - Error Details:');
      validationResult.errors.forEach(error => {
        console.log(`     • ${error.field}: ${error.message}`);
      });
    }

    if (validationResult.warnings.length > 0) {
      console.log('   - Warning Details:');
      validationResult.warnings.forEach(warning => {
        console.log(`     • ${warning.field}: ${warning.message}`);
      });
    }

    if (validationResult.suggestions.length > 0) {
      console.log('   - Suggestion Details:');
      validationResult.suggestions.forEach(suggestion => {
        console.log(`     • ${suggestion.field}: ${suggestion.currentValue} → ${suggestion.suggestedValue} (${suggestion.confidence}%)`);
      });
    }

    // Test 3: Test duplicate detection
    console.log('📝 Testing duplicate detection...');
    const duplicateResult = await validationService.detectDuplicateReceipts(
      uploadResult.receipt,
      mockOCRData,
      organization.id
    );

    console.log(`✅ Duplicate Detection Result:`);
    console.log(`   - Is Duplicate: ${duplicateResult.isDuplicate}`);
    console.log(`   - Confidence: ${duplicateResult.confidence}%`);
    console.log(`   - Similarity Score: ${duplicateResult.similarityScore}%`);
    console.log(`   - Detection Method: ${duplicateResult.detectionMethod}`);
    console.log(`   - Duplicate Receipt IDs: ${duplicateResult.duplicateReceiptIds.length}`);
    console.log(`   - Matching Fields: ${duplicateResult.matchingFields.join(', ')}`);

    if (duplicateResult.recommendations.length > 0) {
      console.log('   - Recommendations:');
      duplicateResult.recommendations.forEach(rec => console.log(`     • ${rec}`));
    }

    // Test 4: Start correction session
    console.log('📝 Testing correction session...');
    const correctionSession = await correctionService.startCorrectionSession(
      uploadResult.receipt.id,
      organization.id,
      user.id
    );

    console.log(`✅ Correction Session Started:`);
    console.log(`   - Session ID: ${correctionSession.id}`);
    console.log(`   - Status: ${correctionSession.status}`);
    console.log(`   - Suggestions: ${correctionSession.suggestions.length}`);

    if (correctionSession.suggestions.length > 0) {
      console.log('   - Available Suggestions:');
      correctionSession.suggestions.forEach(suggestion => {
        console.log(`     • ${suggestion.field}: ${suggestion.currentValue} → ${suggestion.suggestedValue}`);
        console.log(`       Confidence: ${suggestion.confidence}%, Source: ${suggestion.source}`);
        console.log(`       Reason: ${suggestion.reason}`);
      });
    }

    // Test 5: Apply a correction suggestion
    if (correctionSession.suggestions.length > 0) {
      console.log('📝 Testing suggestion application...');
      const firstSuggestion = correctionSession.suggestions[0];
      
      const updatedSession = await correctionService.applyCorrectionSuggestion(
        correctionSession.id,
        firstSuggestion.id,
        user.id
      );

      console.log(`✅ Applied Suggestion:`);
      console.log(`   - Field: ${firstSuggestion.field}`);
      console.log(`   - Original: ${firstSuggestion.currentValue}`);
      console.log(`   - Corrected: ${firstSuggestion.suggestedValue}`);
      console.log(`   - Applied Corrections: ${updatedSession.appliedCorrections.length}`);
      console.log(`   - Remaining Suggestions: ${updatedSession.suggestions.length}`);
    }

    // Test 6: Apply manual correction
    console.log('📝 Testing manual correction...');
    const manualCorrectionSession = await correctionService.applyManualCorrection(
      correctionSession.id,
      'merchantName',
      'Starbucks Coffee',
      user.id,
      'Cleaned up merchant name formatting'
    );

    console.log(`✅ Applied Manual Correction:`);
    console.log(`   - Field: merchantName`);
    console.log(`   - New Value: Starbucks Coffee`);
    console.log(`   - Total Corrections: ${manualCorrectionSession.appliedCorrections.length}`);

    // Test 7: Complete correction session
    console.log('📝 Testing correction session completion...');
    const finalReceipt = await correctionService.completeCorrectionSession(
      correctionSession.id,
      user.id
    );

    console.log(`✅ Correction Session Completed:`);
    console.log(`   - Final Confidence: ${finalReceipt.ocrData?.confidence}%`);
    console.log(`   - Corrections Applied: ${finalReceipt.customFields?.correctionSession?.correctionsApplied}`);

    // Test 8: Test validation with problematic data
    console.log('📝 Testing validation with problematic data...');
    const problematicData: ExtractedReceiptFields = {
      merchantName: '', // Missing merchant name
      amount: -5.00, // Negative amount
      currency: 'INVALID', // Invalid currency
      date: new Date('2025-12-31'), // Future date
      taxAmount: 50.00, // Unreasonably high tax
      totalAmount: 10.00, // Total doesn't match calculation
      tipAmount: 2.00,
      confidence: {
        overall: 45 // Low confidence
      }
    };

    // Create another receipt for problematic data testing
    const problematicUpload = await receiptStorageService.uploadReceipt(
      sampleReceiptBuffer,
      'problematic-receipt.jpg',
      'image/jpeg',
      organization.id,
      user.id,
      {
        receiptType: ReceiptType.MOBILE_CAPTURE,
        description: 'Problematic receipt for validation testing'
      }
    );

    problematicUpload.receipt.ocrData = {
      confidence: 45,
      extractedText: 'Poor quality OCR text',
      extractedFields: problematicData,
      processingTime: 3000,
      ocrProvider: 'AWS_TEXTRACT'
    };

    await em.persistAndFlush(problematicUpload.receipt);

    const problematicValidation = await validationService.validateReceiptData(
      problematicUpload.receipt,
      problematicData,
      organization.id
    );

    console.log(`✅ Problematic Data Validation:`);
    console.log(`   - Is Valid: ${problematicValidation.isValid}`);
    console.log(`   - Score: ${problematicValidation.score}/100`);
    console.log(`   - Errors: ${problematicValidation.errors.length}`);
    console.log(`   - Warnings: ${problematicValidation.warnings.length}`);

    if (problematicValidation.errors.length > 0) {
      console.log('   - Critical Errors Found:');
      problematicValidation.errors.forEach(error => {
        console.log(`     • ${error.field}: ${error.message} (Severity: ${error.severity})`);
      });
    }

    // Test 9: Test validation rules
    console.log('📝 Testing validation rules...');
    const validationRules = await validationService.getValidationRules(organization.id);
    console.log(`✅ Retrieved ${validationRules.length} validation rules`);

    // Create a custom validation rule
    const customRule = await validationService.createValidationRule(
      {
        name: 'Custom Amount Limit',
        description: 'Limit individual expenses to $500',
        type: 'RANGE_VALIDATION',
        severity: 'WARNING',
        field: 'totalAmount',
        condition: 'totalAmount <= 500',
        errorMessage: 'Expense amount exceeds $500 limit',
        autoCorrect: false
      },
      organization.id,
      user.id
    );

    console.log(`✅ Created custom validation rule: ${customRule.name}`);

    // Display test results summary
    console.log('\n📊 Test Results Summary:');
    console.log(`   - Organization: ${organization.name}`);
    console.log(`   - Test User: ${user.name}`);
    console.log(`   - Receipts Created: 2`);
    console.log(`   - Validation Score (Good Receipt): ${validationResult.score}/100`);
    console.log(`   - Validation Score (Problematic): ${problematicValidation.score}/100`);
    console.log(`   - Corrections Applied: ${manualCorrectionSession.appliedCorrections.length}`);
    console.log(`   - Validation Rules: ${validationRules.length + 1}`);
    console.log(`   - Duplicate Detection: ${duplicateResult.isDuplicate ? 'Found' : 'None'}`);

    console.log('\n🎉 All receipt validation and correction tests completed successfully!');

  } catch (error) {
    console.error('❌ Error testing receipt validation system:', error);
    throw error;
  } finally {
    await orm.close();
  }
}

function generateId(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

// Run the test if this file is executed directly
if (require.main === module) {
  testReceiptValidation()
    .then(() => {
      console.log('Tests completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Tests failed:', error);
      process.exit(1);
    });
}

export { testReceiptValidation };
import { EntityManager } from '@mikro-orm/core';
import * as AWS from 'aws-sdk';
import { AuditLogService } from './AuditLogService';

export interface OCRConfig {
  provider: 'AWS_TEXTRACT' | 'GOOGLE_VISION' | 'AZURE_COGNITIVE' | 'TESSERACT';
  region?: string;
  apiKey?: string;
  endpoint?: string;
  enableAsyncProcessing: boolean;
  confidenceThreshold: number;
  maxRetries: number;
  timeoutMs: number;
}

export interface OCRResult {
  success: boolean;
  confidence: number;
  processingTime: number;
  extractedText: string;
  extractedFields: ExtractedReceiptFields;
  rawResponse?: any;
  provider: string;
  errors?: string[];
  warnings?: string[];
}

export interface ExtractedReceiptFields {
  merchantName?: string;
  merchantAddress?: string;
  merchantPhone?: string;
  merchantEmail?: string;
  amount?: number;
  currency?: string;
  date?: Date;
  time?: string;
  taxAmount?: number;
  tipAmount?: number;
  totalAmount?: number;
  paymentMethod?: string;
  cardLast4?: string;
  receiptNumber?: string;
  transactionId?: string;
  items?: ReceiptItem[];
  categories?: string[];
  confidence?: {
    merchantName?: number;
    amount?: number;
    date?: number;
    overall?: number;
  };
}

export interface ReceiptItem {
  description: string;
  quantity?: number;
  unitPrice?: number;
  totalPrice?: number;
  category?: string;
  confidence?: number;
}

export interface OCRProcessingOptions {
  enhanceImage?: boolean;
  detectTables?: boolean;
  detectForms?: boolean;
  extractLineItems?: boolean;
  validateFields?: boolean;
  fallbackProviders?: string[];
}

export class OCRService {
  private textract: AWS.Textract;
  private auditLogService: AuditLogService;
  private config: OCRConfig;

  constructor(private em: EntityManager, config: OCRConfig) {
    this.config = config;
    this.auditLogService = new AuditLogService(em);

    if (config.provider === 'AWS_TEXTRACT') {
      this.textract = new AWS.Textract({
        region: config.region,
        maxRetries: config.maxRetries
      });
    }
  }

  async processReceipt(
    imageBuffer: Buffer,
    receiptId: string,
    organizationId: string,
    options: OCRProcessingOptions = {}
  ): Promise<OCRResult> {
    const startTime = Date.now();

    try {
      let result: OCRResult;

      switch (this.config.provider) {
        case 'AWS_TEXTRACT':
          result = await this.processWithTextract(imageBuffer, options);
          break;
        case 'GOOGLE_VISION':
          result = await this.processWithGoogleVision(imageBuffer, options);
          break;
        case 'AZURE_COGNITIVE':
          result = await this.processWithAzureCognitive(imageBuffer, options);
          break;
        case 'TESSERACT':
          result = await this.processWithTesseract(imageBuffer, options);
          break;
        default:
          throw new Error(`Unsupported OCR provider: ${this.config.provider}`);
      }

      result.processingTime = Date.now() - startTime;
      result.provider = this.config.provider;

      // Validate and enhance extracted fields
      if (options.validateFields) {
        result = await this.validateExtractedFields(result);
      }

      // Log successful OCR processing
      await this.auditLogService.logAction({
        organizationId,
        userId: 'system',
        userEmail: '',
        action: 'OCR_PROCESSING_COMPLETED',
        resource: 'RECEIPT',
        resourceId: receiptId,
        details: {
          provider: this.config.provider,
          confidence: result.confidence,
          processingTime: result.processingTime,
          extractedFieldsCount: Object.keys(result.extractedFields).length,
          hasErrors: (result.errors?.length || 0) > 0,
          hasWarnings: (result.warnings?.length || 0) > 0
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: result.success ? 'LOW' : 'MEDIUM',
        category: 'DATA_PROCESSING',
        success: result.success
      });

      return result;

    } catch (error) {
      const processingTime = Date.now() - startTime;

      // Log failed OCR processing
      await this.auditLogService.logAction({
        organizationId,
        userId: 'system',
        userEmail: '',
        action: 'OCR_PROCESSING_FAILED',
        resource: 'RECEIPT',
        resourceId: receiptId,
        details: {
          provider: this.config.provider,
          processingTime,
          error: error.message
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'DATA_PROCESSING',
        success: false
      });

      return {
        success: false,
        confidence: 0,
        processingTime,
        extractedText: '',
        extractedFields: {},
        provider: this.config.provider,
        errors: [error.message]
      };
    }
  }

  private async processWithTextract(
    imageBuffer: Buffer,
    options: OCRProcessingOptions
  ): Promise<OCRResult> {
    const params: AWS.Textract.AnalyzeExpenseRequest = {
      Document: {
        Bytes: imageBuffer
      }
    };

    const response = await this.textract.analyzeExpense(params).promise();
    
    return this.parseTextractResponse(response);
  }

  private parseTextractResponse(response: AWS.Textract.AnalyzeExpenseResponse): OCRResult {
    const result: OCRResult = {
      success: true,
      confidence: 0,
      processingTime: 0,
      extractedText: '',
      extractedFields: {},
      provider: 'AWS_TEXTRACT',
      rawResponse: response
    };

    if (!response.ExpenseDocuments || response.ExpenseDocuments.length === 0) {
      result.success = false;
      result.errors = ['No expense documents found in response'];
      return result;
    }

    const expenseDoc = response.ExpenseDocuments[0];
    const summaryFields = expenseDoc.SummaryFields || [];
    const lineItems = expenseDoc.LineItemGroups || [];

    // Extract summary fields
    const extractedFields: ExtractedReceiptFields = {};
    let totalConfidence = 0;
    let fieldCount = 0;

    summaryFields.forEach(field => {
      const type = field.Type?.Text;
      const value = field.ValueDetection?.Text;
      const confidence = field.ValueDetection?.Confidence || 0;

      if (type && value) {
        switch (type.toLowerCase()) {
          case 'vendor_name':
          case 'merchant_name':
            extractedFields.merchantName = value;
            extractedFields.confidence = { ...extractedFields.confidence, merchantName: confidence };
            break;
          case 'vendor_address':
            extractedFields.merchantAddress = value;
            break;
          case 'vendor_phone':
            extractedFields.merchantPhone = value;
            break;
          case 'total':
          case 'amount_paid':
            extractedFields.totalAmount = this.parseAmount(value);
            extractedFields.confidence = { ...extractedFields.confidence, amount: confidence };
            break;
          case 'subtotal':
            extractedFields.amount = this.parseAmount(value);
            break;
          case 'tax':
            extractedFields.taxAmount = this.parseAmount(value);
            break;
          case 'tip':
            extractedFields.tipAmount = this.parseAmount(value);
            break;
          case 'invoice_receipt_date':
          case 'date':
            extractedFields.date = this.parseDate(value);
            extractedFields.confidence = { ...extractedFields.confidence, date: confidence };
            break;
          case 'invoice_receipt_id':
            extractedFields.receiptNumber = value;
            break;
        }

        totalConfidence += confidence;
        fieldCount++;
      }
    });

    // Extract line items
    if (lineItems.length > 0) {
      extractedFields.items = [];
      
      lineItems.forEach(group => {
        group.LineItems?.forEach(item => {
          const receiptItem: ReceiptItem = {
            description: '',
            confidence: 0
          };

          item.LineItemExpenseFields?.forEach(field => {
            const type = field.Type?.Text;
            const value = field.ValueDetection?.Text;
            const confidence = field.ValueDetection?.Confidence || 0;

            switch (type?.toLowerCase()) {
              case 'item':
              case 'description':
                receiptItem.description = value || '';
                receiptItem.confidence = confidence;
                break;
              case 'price':
                receiptItem.totalPrice = this.parseAmount(value || '');
                break;
              case 'quantity':
                receiptItem.quantity = parseInt(value || '1');
                break;
            }
          });

          if (receiptItem.description) {
            extractedFields.items!.push(receiptItem);
          }
        });
      });
    }

    // Calculate overall confidence
    result.confidence = fieldCount > 0 ? totalConfidence / fieldCount : 0;
    extractedFields.confidence = { ...extractedFields.confidence, overall: result.confidence };

    // Build extracted text from all detected text
    result.extractedText = this.buildExtractedText(summaryFields, lineItems);
    result.extractedFields = extractedFields;

    // Add warnings for low confidence fields
    result.warnings = [];
    if (extractedFields.confidence?.merchantName && extractedFields.confidence.merchantName < 80) {
      result.warnings.push('Low confidence in merchant name detection');
    }
    if (extractedFields.confidence?.amount && extractedFields.confidence.amount < 80) {
      result.warnings.push('Low confidence in amount detection');
    }
    if (extractedFields.confidence?.date && extractedFields.confidence.date < 80) {
      result.warnings.push('Low confidence in date detection');
    }

    return result;
  }

  private async processWithGoogleVision(
    imageBuffer: Buffer,
    options: OCRProcessingOptions
  ): Promise<OCRResult> {
    // Google Vision API implementation would go here
    // For now, return a mock response
    return {
      success: false,
      confidence: 0,
      processingTime: 0,
      extractedText: '',
      extractedFields: {},
      provider: 'GOOGLE_VISION',
      errors: ['Google Vision API not implemented yet']
    };
  }

  private async processWithAzureCognitive(
    imageBuffer: Buffer,
    options: OCRProcessingOptions
  ): Promise<OCRResult> {
    // Azure Cognitive Services implementation would go here
    // For now, return a mock response
    return {
      success: false,
      confidence: 0,
      processingTime: 0,
      extractedText: '',
      extractedFields: {},
      provider: 'AZURE_COGNITIVE',
      errors: ['Azure Cognitive Services API not implemented yet']
    };
  }

  private async processWithTesseract(
    imageBuffer: Buffer,
    options: OCRProcessingOptions
  ): Promise<OCRResult> {
    // Tesseract implementation would go here
    // For now, return a mock response
    return {
      success: false,
      confidence: 0,
      processingTime: 0,
      extractedText: '',
      extractedFields: {},
      provider: 'TESSERACT',
      errors: ['Tesseract OCR not implemented yet']
    };
  }

  private async validateExtractedFields(result: OCRResult): Promise<OCRResult> {
    const warnings = result.warnings || [];
    const fields = result.extractedFields;

    // Validate amount
    if (fields.totalAmount && fields.amount && fields.taxAmount) {
      const calculatedTotal = fields.amount + fields.taxAmount + (fields.tipAmount || 0);
      const difference = Math.abs(calculatedTotal - fields.totalAmount);
      
      if (difference > 0.01) {
        warnings.push(`Total amount mismatch: calculated ${calculatedTotal}, extracted ${fields.totalAmount}`);
      }
    }

    // Validate date
    if (fields.date) {
      const now = new Date();
      const receiptDate = new Date(fields.date);
      
      if (receiptDate > now) {
        warnings.push('Receipt date is in the future');
      }
      
      const oneYearAgo = new Date();
      oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
      
      if (receiptDate < oneYearAgo) {
        warnings.push('Receipt date is more than one year old');
      }
    }

    // Validate merchant name
    if (fields.merchantName && fields.merchantName.length < 2) {
      warnings.push('Merchant name appears to be too short');
    }

    // Validate amounts are positive
    if (fields.totalAmount && fields.totalAmount <= 0) {
      warnings.push('Total amount should be positive');
    }

    result.warnings = warnings;
    return result;
  }

  private parseAmount(amountStr: string): number | undefined {
    if (!amountStr) return undefined;
    
    // Remove currency symbols and whitespace
    const cleanAmount = amountStr.replace(/[$€£¥₹,\s]/g, '');
    const amount = parseFloat(cleanAmount);
    
    return isNaN(amount) ? undefined : amount;
  }

  private parseDate(dateStr: string): Date | undefined {
    if (!dateStr) return undefined;
    
    // Try various date formats
    const formats = [
      /(\d{1,2})\/(\d{1,2})\/(\d{4})/,  // MM/DD/YYYY
      /(\d{1,2})-(\d{1,2})-(\d{4})/,   // MM-DD-YYYY
      /(\d{4})-(\d{1,2})-(\d{1,2})/,   // YYYY-MM-DD
      /(\d{1,2})\.(\d{1,2})\.(\d{4})/  // MM.DD.YYYY
    ];

    for (const format of formats) {
      const match = dateStr.match(format);
      if (match) {
        const [, part1, part2, part3] = match;
        
        // Try different interpretations
        const date1 = new Date(parseInt(part3), parseInt(part1) - 1, parseInt(part2));
        const date2 = new Date(parseInt(part1), parseInt(part2) - 1, parseInt(part3));
        
        // Return the date that makes more sense (not in future, reasonable year)
        const now = new Date();
        if (date1 <= now && date1.getFullYear() > 2000) {
          return date1;
        }
        if (date2 <= now && date2.getFullYear() > 2000) {
          return date2;
        }
      }
    }

    // Fallback to Date constructor
    const parsedDate = new Date(dateStr);
    return isNaN(parsedDate.getTime()) ? undefined : parsedDate;
  }

  private buildExtractedText(summaryFields: any[], lineItems: any[]): string {
    let text = '';
    
    // Add summary fields text
    summaryFields.forEach(field => {
      if (field.ValueDetection?.Text) {
        text += field.ValueDetection.Text + '\n';
      }
    });
    
    // Add line items text
    lineItems.forEach(group => {
      group.LineItems?.forEach((item: any) => {
        item.LineItemExpenseFields?.forEach((field: any) => {
          if (field.ValueDetection?.Text) {
            text += field.ValueDetection.Text + '\n';
          }
        });
      });
    });
    
    return text.trim();
  }

  async processReceiptAsync(
    imageBuffer: Buffer,
    receiptId: string,
    organizationId: string,
    options: OCRProcessingOptions = {}
  ): Promise<string> {
    // For async processing, we would typically:
    // 1. Upload the image to S3
    // 2. Start an async Textract job
    // 3. Return a job ID
    // 4. Poll for completion or use SNS notifications
    
    // For now, return a mock job ID
    const jobId = `ocr-job-${Date.now()}-${Math.random().toString(36).substring(2)}`;
    
    // In a real implementation, you would start the async job here
    // and store the job ID in the database for tracking
    
    return jobId;
  }

  async getAsyncResult(jobId: string): Promise<OCRResult | null> {
    // In a real implementation, this would check the status of an async OCR job
    // and return the result if completed
    
    return null;
  }

  async enhanceImageForOCR(imageBuffer: Buffer): Promise<Buffer> {
    // Image enhancement techniques for better OCR results:
    // 1. Contrast adjustment
    // 2. Noise reduction
    // 3. Deskewing
    // 4. Binarization
    
    // For now, return the original buffer
    // In a real implementation, you would use image processing libraries
    return imageBuffer;
  }

  getProviderCapabilities(): {
    supportsAsync: boolean;
    supportsTableDetection: boolean;
    supportsFormDetection: boolean;
    supportsLineItems: boolean;
    maxFileSize: number;
    supportedFormats: string[];
  } {
    switch (this.config.provider) {
      case 'AWS_TEXTRACT':
        return {
          supportsAsync: true,
          supportsTableDetection: true,
          supportsFormDetection: true,
          supportsLineItems: true,
          maxFileSize: 10 * 1024 * 1024, // 10MB
          supportedFormats: ['image/jpeg', 'image/png', 'application/pdf']
        };
      case 'GOOGLE_VISION':
        return {
          supportsAsync: true,
          supportsTableDetection: false,
          supportsFormDetection: false,
          supportsLineItems: false,
          maxFileSize: 20 * 1024 * 1024, // 20MB
          supportedFormats: ['image/jpeg', 'image/png', 'image/gif', 'image/bmp', 'image/webp', 'application/pdf']
        };
      default:
        return {
          supportsAsync: false,
          supportsTableDetection: false,
          supportsFormDetection: false,
          supportsLineItems: false,
          maxFileSize: 5 * 1024 * 1024, // 5MB
          supportedFormats: ['image/jpeg', 'image/png']
        };
    }
  }
}
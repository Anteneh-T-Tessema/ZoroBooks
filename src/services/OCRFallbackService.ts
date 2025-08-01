import { EntityManager } from '@mikro-orm/core';
import { OCRService, OCRResult, OCRConfig } from './OCRService';
import { AuditLogService } from './AuditLogService';

export interface FallbackConfig {
  enableFallback: boolean;
  fallbackProviders: string[];
  maxFallbackAttempts: number;
  fallbackDelayMs: number;
  confidenceThreshold: number;
}

export interface FallbackResult {
  success: boolean;
  finalResult?: OCRResult;
  attempts: Array<{
    provider: string;
    result: OCRResult;
    attemptNumber: number;
    timestamp: Date;
  }>;
  totalProcessingTime: number;
  bestConfidence: number;
  fallbackUsed: boolean;
}

export class OCRFallbackService {
  private auditLogService: AuditLogService;
  private ocrServices: Map<string, OCRService> = new Map();

  constructor(
    private em: EntityManager,
    private config: FallbackConfig
  ) {
    this.auditLogService = new AuditLogService(em);
    this.initializeFallbackProviders();
  }

  private initializeFallbackProviders(): void {
    // Initialize primary and fallback OCR services
    const providers = ['AWS_TEXTRACT', 'GOOGLE_VISION', 'AZURE_COGNITIVE', 'TESSERACT'];
    
    providers.forEach(provider => {
      const ocrConfig: OCRConfig = {
        provider: provider as any,
        region: process.env.AWS_REGION || 'us-east-1',
        enableAsyncProcessing: false, // Use sync for fallback
        confidenceThreshold: this.config.confidenceThreshold,
        maxRetries: 1, // Single retry for fallback
        timeoutMs: 15000 // Shorter timeout for fallback
      };

      this.ocrServices.set(provider, new OCRService(this.em, ocrConfig));
    });
  }

  async processWithFallback(
    imageBuffer: Buffer,
    receiptId: string,
    organizationId: string,
    primaryProvider: string = 'AWS_TEXTRACT'
  ): Promise<FallbackResult> {
    const startTime = Date.now();
    const attempts: FallbackResult['attempts'] = [];
    let bestResult: OCRResult | undefined;
    let bestConfidence = 0;
    let fallbackUsed = false;

    try {
      // Attempt 1: Primary provider
      const primaryService = this.ocrServices.get(primaryProvider);
      if (!primaryService) {
        throw new Error(`Primary OCR provider ${primaryProvider} not available`);
      }

      console.log(`Attempting OCR with primary provider: ${primaryProvider}`);
      const primaryResult = await primaryService.processReceipt(
        imageBuffer,
        receiptId,
        organizationId,
        {
          enhanceImage: true,
          detectTables: true,
          detectForms: true,
          extractLineItems: true,
          validateFields: true
        }
      );

      attempts.push({
        provider: primaryProvider,
        result: primaryResult,
        attemptNumber: 1,
        timestamp: new Date()
      });

      bestResult = primaryResult;
      bestConfidence = primaryResult.confidence;

      // Check if primary result meets confidence threshold
      if (primaryResult.success && primaryResult.confidence >= this.config.confidenceThreshold) {
        console.log(`Primary provider succeeded with confidence ${primaryResult.confidence}%`);
        
        await this.logFallbackAttempt(organizationId, receiptId, {
          primaryProvider,
          fallbackUsed: false,
          finalConfidence: primaryResult.confidence,
          totalAttempts: 1,
          processingTime: Date.now() - startTime
        });

        return {
          success: true,
          finalResult: primaryResult,
          attempts,
          totalProcessingTime: Date.now() - startTime,
          bestConfidence,
          fallbackUsed: false
        };
      }

      // Primary failed or low confidence - try fallback providers
      if (this.config.enableFallback && this.config.fallbackProviders.length > 0) {
        console.log(`Primary provider confidence ${primaryResult.confidence}% below threshold ${this.config.confidenceThreshold}%. Trying fallback providers...`);
        fallbackUsed = true;

        for (let i = 0; i < this.config.fallbackProviders.length && i < this.config.maxFallbackAttempts; i++) {
          const fallbackProvider = this.config.fallbackProviders[i];
          
          if (fallbackProvider === primaryProvider) {
            continue; // Skip if same as primary
          }

          const fallbackService = this.ocrServices.get(fallbackProvider);
          if (!fallbackService) {
            console.log(`Fallback provider ${fallbackProvider} not available, skipping...`);
            continue;
          }

          // Add delay between attempts
          if (this.config.fallbackDelayMs > 0) {
            await new Promise(resolve => setTimeout(resolve, this.config.fallbackDelayMs));
          }

          try {
            console.log(`Attempting OCR with fallback provider: ${fallbackProvider}`);
            const fallbackResult = await fallbackService.processReceipt(
              imageBuffer,
              receiptId,
              organizationId,
              {
                enhanceImage: true,
                detectTables: false, // Simpler processing for fallback
                detectForms: false,
                extractLineItems: true,
                validateFields: true
              }
            );

            attempts.push({
              provider: fallbackProvider,
              result: fallbackResult,
              attemptNumber: i + 2,
              timestamp: new Date()
            });

            // Update best result if this one is better
            if (fallbackResult.success && fallbackResult.confidence > bestConfidence) {
              bestResult = fallbackResult;
              bestConfidence = fallbackResult.confidence;
              console.log(`Fallback provider ${fallbackProvider} achieved better confidence: ${fallbackResult.confidence}%`);
            }

            // If we meet the threshold, we can stop
            if (fallbackResult.success && fallbackResult.confidence >= this.config.confidenceThreshold) {
              console.log(`Fallback provider ${fallbackProvider} met confidence threshold`);
              break;
            }

          } catch (fallbackError) {
            console.log(`Fallback provider ${fallbackProvider} failed: ${fallbackError.message}`);
            
            // Add failed attempt to log
            attempts.push({
              provider: fallbackProvider,
              result: {
                success: false,
                confidence: 0,
                processingTime: 0,
                extractedText: '',
                extractedFields: {},
                provider: fallbackProvider,
                errors: [fallbackError.message]
              },
              attemptNumber: i + 2,
              timestamp: new Date()
            });
          }
        }
      }

      const totalProcessingTime = Date.now() - startTime;

      // Log fallback completion
      await this.logFallbackAttempt(organizationId, receiptId, {
        primaryProvider,
        fallbackUsed,
        finalConfidence: bestConfidence,
        totalAttempts: attempts.length,
        processingTime: totalProcessingTime,
        fallbackProviders: this.config.fallbackProviders
      });

      return {
        success: bestResult?.success || false,
        finalResult: bestResult,
        attempts,
        totalProcessingTime,
        bestConfidence,
        fallbackUsed
      };

    } catch (error) {
      const totalProcessingTime = Date.now() - startTime;

      // Log fallback failure
      await this.logFallbackAttempt(organizationId, receiptId, {
        primaryProvider,
        fallbackUsed,
        finalConfidence: 0,
        totalAttempts: attempts.length,
        processingTime: totalProcessingTime,
        error: error.message
      });

      return {
        success: false,
        attempts,
        totalProcessingTime,
        bestConfidence: 0,
        fallbackUsed
      };
    }
  }

  async enhanceImageForRetry(imageBuffer: Buffer, previousAttempts: number): Promise<Buffer> {
    // Apply different enhancement techniques based on attempt number
    // This is a simplified implementation - in production you'd use image processing libraries
    
    switch (previousAttempts) {
      case 1:
        // First retry: Basic contrast enhancement
        return await this.enhanceContrast(imageBuffer);
      
      case 2:
        // Second retry: Noise reduction
        return await this.reduceNoise(imageBuffer);
      
      case 3:
        // Third retry: Deskewing
        return await this.deskewImage(imageBuffer);
      
      default:
        // Additional retries: Combination of techniques
        let enhanced = await this.enhanceContrast(imageBuffer);
        enhanced = await this.reduceNoise(enhanced);
        enhanced = await this.deskewImage(enhanced);
        return enhanced;
    }
  }

  private async enhanceContrast(imageBuffer: Buffer): Promise<Buffer> {
    // Placeholder for contrast enhancement
    // In production, use libraries like Sharp, ImageMagick, or OpenCV
    console.log('Applying contrast enhancement...');
    return imageBuffer;
  }

  private async reduceNoise(imageBuffer: Buffer): Promise<Buffer> {
    // Placeholder for noise reduction
    console.log('Applying noise reduction...');
    return imageBuffer;
  }

  private async deskewImage(imageBuffer: Buffer): Promise<Buffer> {
    // Placeholder for deskewing
    console.log('Applying deskewing...');
    return imageBuffer;
  }

  async combineResults(results: OCRResult[]): Promise<OCRResult> {
    if (results.length === 0) {
      throw new Error('No results to combine');
    }

    if (results.length === 1) {
      return results[0];
    }

    // Find the result with highest confidence
    const bestResult = results.reduce((best, current) => 
      current.confidence > best.confidence ? current : best
    );

    // Combine extracted fields from all results
    const combinedFields: any = {};
    const fieldConfidences: any = {};

    results.forEach(result => {
      if (result.success && result.extractedFields) {
        Object.entries(result.extractedFields).forEach(([field, value]) => {
          if (value !== undefined && value !== null && value !== '') {
            const confidence = result.extractedFields.confidence?.[field] || result.confidence;
            
            if (!combinedFields[field] || (fieldConfidences[field] || 0) < confidence) {
              combinedFields[field] = value;
              fieldConfidences[field] = confidence;
            }
          }
        });
      }
    });

    // Calculate combined confidence
    const avgConfidence = results.reduce((sum, r) => sum + r.confidence, 0) / results.length;
    const maxConfidence = Math.max(...results.map(r => r.confidence));
    const combinedConfidence = (avgConfidence + maxConfidence) / 2;

    // Combine extracted text
    const combinedText = results
      .filter(r => r.success && r.extractedText)
      .map(r => r.extractedText)
      .join('\n---\n');

    return {
      success: bestResult.success,
      confidence: combinedConfidence,
      processingTime: results.reduce((sum, r) => sum + r.processingTime, 0),
      extractedText: combinedText,
      extractedFields: {
        ...combinedFields,
        confidence: fieldConfidences
      },
      provider: 'COMBINED',
      warnings: results.flatMap(r => r.warnings || []),
      rawResponse: {
        combinedFrom: results.map(r => ({
          provider: r.provider,
          confidence: r.confidence,
          success: r.success
        }))
      }
    };
  }

  private async logFallbackAttempt(
    organizationId: string,
    receiptId: string,
    details: any
  ): Promise<void> {
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'OCR_FALLBACK_COMPLETED',
      resource: 'RECEIPT',
      resourceId: receiptId,
      details,
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: details.fallbackUsed ? 'MEDIUM' : 'LOW',
      category: 'DATA_PROCESSING',
      success: details.finalConfidence > 0
    });
  }

  getProviderPriority(): string[] {
    // Return providers in order of preference based on performance
    // This could be dynamically updated based on historical performance
    return ['AWS_TEXTRACT', 'GOOGLE_VISION', 'AZURE_COGNITIVE', 'TESSERACT'];
  }

  async updateProviderPerformance(
    provider: string,
    confidence: number,
    processingTime: number,
    success: boolean
  ): Promise<void> {
    // In a production system, this would update provider performance metrics
    // and potentially reorder the fallback priority
    console.log(`Updating performance for ${provider}: confidence=${confidence}%, time=${processingTime}ms, success=${success}`);
  }
}
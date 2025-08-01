import { EntityManager } from '@mikro-orm/core';
import { OCRService, OCRResult, OCRProcessingOptions } from './OCRService';
import { ReceiptStorageService } from './ReceiptStorageService';
import { Receipt, ReceiptStatus } from '../models/Receipt';
import { AuditLogService } from './AuditLogService';

export interface ProcessingQueue {
  id: string;
  receiptId: string;
  organizationId: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'RETRYING';
  attempts: number;
  maxAttempts: number;
  createdAt: Date;
  processedAt?: Date;
  error?: string;
  options?: OCRProcessingOptions;
}

export interface ProcessingResult {
  receiptId: string;
  success: boolean;
  ocrResult?: OCRResult;
  error?: string;
  processingTime: number;
  queueTime: number;
}

export interface ProcessingStats {
  totalProcessed: number;
  successfulProcessed: number;
  failedProcessed: number;
  averageProcessingTime: number;
  averageConfidence: number;
  queueLength: number;
  processingRate: number; // receipts per minute
}

export class ReceiptProcessingService {
  private ocrService: OCRService;
  private receiptStorageService: ReceiptStorageService;
  private auditLogService: AuditLogService;
  private processingQueue: Map<string, ProcessingQueue> = new Map();
  private isProcessing: boolean = false;
  private processingStats: ProcessingStats = {
    totalProcessed: 0,
    successfulProcessed: 0,
    failedProcessed: 0,
    averageProcessingTime: 0,
    averageConfidence: 0,
    queueLength: 0,
    processingRate: 0
  };

  constructor(
    private em: EntityManager,
    ocrService: OCRService
  ) {
    this.ocrService = ocrService;
    this.receiptStorageService = new ReceiptStorageService(em);
    this.auditLogService = new AuditLogService(em);

    // Start processing queue
    this.startQueueProcessor();
  }

  async queueReceiptForProcessing(
    receiptId: string,
    organizationId: string,
    priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT' = 'NORMAL',
    options?: OCRProcessingOptions
  ): Promise<string> {
    const queueId = this.generateId();
    
    const queueItem: ProcessingQueue = {
      id: queueId,
      receiptId,
      organizationId,
      priority,
      status: 'PENDING',
      attempts: 0,
      maxAttempts: 3,
      createdAt: new Date(),
      options
    };

    this.processingQueue.set(queueId, queueItem);
    this.processingStats.queueLength = this.processingQueue.size;

    // Log queue addition
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'RECEIPT_QUEUED_FOR_PROCESSING',
      resource: 'RECEIPT',
      resourceId: receiptId,
      details: {
        queueId,
        priority,
        queueLength: this.processingStats.queueLength
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'DATA_PROCESSING',
      success: true
    });

    return queueId;
  }

  async processReceiptImmediately(
    receiptId: string,
    organizationId: string,
    options?: OCRProcessingOptions
  ): Promise<ProcessingResult> {
    const startTime = Date.now();
    
    try {
      // Get receipt from database
      const receipt = await this.receiptStorageService.getReceipt(receiptId, organizationId);
      if (!receipt) {
        throw new Error('Receipt not found');
      }

      // Update receipt status to processing
      await this.receiptStorageService.updateReceiptStatus(
        receiptId,
        organizationId,
        ReceiptStatus.PROCESSING,
        'system'
      );

      // Load image buffer (in real implementation, this would load from storage)
      const imageBuffer = await this.loadReceiptImage(receipt);

      // Process with OCR
      const ocrResult = await this.ocrService.processReceipt(
        imageBuffer,
        receiptId,
        organizationId,
        options
      );

      // Update receipt with OCR data
      await this.updateReceiptWithOCRData(receipt, ocrResult);

      // Update receipt status based on OCR result
      const newStatus = ocrResult.success ? ReceiptStatus.PROCESSED : ReceiptStatus.FAILED;
      await this.receiptStorageService.updateReceiptStatus(
        receiptId,
        organizationId,
        newStatus,
        'system',
        ocrResult.success ? 'OCR processing completed' : `OCR processing failed: ${ocrResult.errors?.join(', ')}`
      );

      const processingTime = Date.now() - startTime;

      // Update stats
      this.updateProcessingStats(ocrResult, processingTime);

      return {
        receiptId,
        success: ocrResult.success,
        ocrResult,
        processingTime,
        queueTime: 0
      };

    } catch (error) {
      const processingTime = Date.now() - startTime;

      // Update receipt status to failed
      await this.receiptStorageService.updateReceiptStatus(
        receiptId,
        organizationId,
        ReceiptStatus.FAILED,
        'system',
        `Processing failed: ${error.message}`
      );

      // Update stats
      this.processingStats.totalProcessed++;
      this.processingStats.failedProcessed++;

      return {
        receiptId,
        success: false,
        error: error.message,
        processingTime,
        queueTime: 0
      };
    }
  }

  async batchProcessReceipts(
    receiptIds: string[],
    organizationId: string,
    options?: OCRProcessingOptions
  ): Promise<ProcessingResult[]> {
    const results: ProcessingResult[] = [];
    
    // Process receipts in parallel with concurrency limit
    const concurrencyLimit = 5;
    const chunks = this.chunkArray(receiptIds, concurrencyLimit);

    for (const chunk of chunks) {
      const chunkPromises = chunk.map(receiptId =>
        this.processReceiptImmediately(receiptId, organizationId, options)
      );

      const chunkResults = await Promise.allSettled(chunkPromises);
      
      chunkResults.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          results.push(result.value);
        } else {
          results.push({
            receiptId: chunk[index],
            success: false,
            error: result.reason.message,
            processingTime: 0,
            queueTime: 0
          });
        }
      });
    }

    // Log batch processing completion
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'BATCH_RECEIPT_PROCESSING_COMPLETED',
      resource: 'RECEIPT',
      resourceId: 'BATCH',
      details: {
        totalReceipts: receiptIds.length,
        successfulReceipts: results.filter(r => r.success).length,
        failedReceipts: results.filter(r => !r.success).length,
        averageProcessingTime: results.reduce((sum, r) => sum + r.processingTime, 0) / results.length
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_PROCESSING',
      success: true
    });

    return results;
  }

  async getProcessingStatus(queueId: string): Promise<ProcessingQueue | null> {
    return this.processingQueue.get(queueId) || null;
  }

  async getQueueStatus(): Promise<{
    pending: number;
    processing: number;
    completed: number;
    failed: number;
    retrying: number;
  }> {
    const status = {
      pending: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      retrying: 0
    };

    this.processingQueue.forEach(item => {
      switch (item.status) {
        case 'PENDING':
          status.pending++;
          break;
        case 'PROCESSING':
          status.processing++;
          break;
        case 'COMPLETED':
          status.completed++;
          break;
        case 'FAILED':
          status.failed++;
          break;
        case 'RETRYING':
          status.retrying++;
          break;
      }
    });

    return status;
  }

  getProcessingStats(): ProcessingStats {
    return { ...this.processingStats };
  }

  async retryFailedProcessing(
    receiptId: string,
    organizationId: string,
    options?: OCRProcessingOptions
  ): Promise<ProcessingResult> {
    // Find failed queue item
    const queueItem = Array.from(this.processingQueue.values())
      .find(item => item.receiptId === receiptId && item.status === 'FAILED');

    if (queueItem && queueItem.attempts < queueItem.maxAttempts) {
      queueItem.status = 'RETRYING';
      queueItem.attempts++;
      queueItem.options = { ...queueItem.options, ...options };

      return await this.processReceiptImmediately(receiptId, organizationId, queueItem.options);
    }

    throw new Error('Receipt not found in failed queue or max attempts exceeded');
  }

  private async startQueueProcessor(): Promise<void> {
    if (this.isProcessing) return;
    
    this.isProcessing = true;

    // Process queue every 5 seconds
    setInterval(async () => {
      await this.processQueue();
    }, 5000);
  }

  private async processQueue(): Promise<void> {
    // Get pending items sorted by priority and creation time
    const pendingItems = Array.from(this.processingQueue.values())
      .filter(item => item.status === 'PENDING' || item.status === 'RETRYING')
      .sort((a, b) => {
        // Priority order: URGENT > HIGH > NORMAL > LOW
        const priorityOrder = { URGENT: 4, HIGH: 3, NORMAL: 2, LOW: 1 };
        const priorityDiff = priorityOrder[b.priority] - priorityOrder[a.priority];
        
        if (priorityDiff !== 0) return priorityDiff;
        
        // If same priority, process older items first
        return a.createdAt.getTime() - b.createdAt.getTime();
      });

    // Process up to 3 items concurrently
    const itemsToProcess = pendingItems.slice(0, 3);

    const processingPromises = itemsToProcess.map(async (item) => {
      item.status = 'PROCESSING';
      
      try {
        const result = await this.processReceiptImmediately(
          item.receiptId,
          item.organizationId,
          item.options
        );

        item.status = result.success ? 'COMPLETED' : 'FAILED';
        item.processedAt = new Date();
        
        if (!result.success) {
          item.error = result.error;
        }

        // Remove completed items from queue after 1 hour
        if (item.status === 'COMPLETED') {
          setTimeout(() => {
            this.processingQueue.delete(item.id);
            this.processingStats.queueLength = this.processingQueue.size;
          }, 60 * 60 * 1000);
        }

      } catch (error) {
        item.status = 'FAILED';
        item.error = error.message;
        item.processedAt = new Date();
      }
    });

    await Promise.allSettled(processingPromises);
  }

  private async loadReceiptImage(receipt: Receipt): Promise<Buffer> {
    // In a real implementation, this would load the image from file system or cloud storage
    // For now, return a mock buffer
    return Buffer.from('mock image data');
  }

  private async updateReceiptWithOCRData(receipt: Receipt, ocrResult: OCRResult): Promise<void> {
    receipt.ocrData = {
      confidence: ocrResult.confidence,
      extractedText: ocrResult.extractedText,
      extractedFields: ocrResult.extractedFields,
      processingTime: ocrResult.processingTime,
      ocrProvider: ocrResult.provider,
      rawResponse: ocrResult.rawResponse
    };

    receipt.processedAt = new Date();
    receipt.updatedAt = new Date();

    await this.em.persistAndFlush(receipt);
  }

  private updateProcessingStats(ocrResult: OCRResult, processingTime: number): void {
    this.processingStats.totalProcessed++;
    
    if (ocrResult.success) {
      this.processingStats.successfulProcessed++;
      
      // Update average confidence
      const totalConfidence = this.processingStats.averageConfidence * (this.processingStats.successfulProcessed - 1) + ocrResult.confidence;
      this.processingStats.averageConfidence = totalConfidence / this.processingStats.successfulProcessed;
    } else {
      this.processingStats.failedProcessed++;
    }

    // Update average processing time
    const totalTime = this.processingStats.averageProcessingTime * (this.processingStats.totalProcessed - 1) + processingTime;
    this.processingStats.averageProcessingTime = totalTime / this.processingStats.totalProcessed;

    // Calculate processing rate (receipts per minute)
    // This is a simplified calculation - in production you'd want a more sophisticated approach
    this.processingStats.processingRate = this.processingStats.totalProcessed / (Date.now() / 60000);
  }

  private chunkArray<T>(array: T[], chunkSize: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < array.length; i += chunkSize) {
      chunks.push(array.slice(i, i + chunkSize));
    }
    return chunks;
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
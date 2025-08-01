import { EntityManager } from '@mikro-orm/core';
import { FileUploadService, UploadedFile } from './FileUploadService';
import { Receipt, ReceiptType, ReceiptStatus } from '../models/Receipt';
import { AuditLogService } from './AuditLogService';

export interface ReceiptUploadOptions {
  expenseId?: string;
  receiptType: ReceiptType;
  description?: string;
  metadata?: {
    ipAddress?: string;
    userAgent?: string;
    deviceInfo?: string;
    location?: {
      latitude: number;
      longitude: number;
    };
  };
}

export interface ReceiptProcessingResult {
  receipt: Receipt;
  warnings: string[];
  processingTime: number;
}

export interface BulkUploadResult {
  successful: Receipt[];
  failed: Array<{
    fileName: string;
    error: string;
  }>;
  summary: {
    total: number;
    successful: number;
    failed: number;
    totalSize: number;
  };
}

export class ReceiptStorageService {
  private fileUploadService: FileUploadService;
  private auditLogService: AuditLogService;

  constructor(private em: EntityManager) {
    this.fileUploadService = new FileUploadService(em, {
      maxFileSize: 15 * 1024 * 1024, // 15MB for receipts
      allowedMimeTypes: [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/gif',
        'image/webp',
        'image/bmp',
        'image/tiff',
        'application/pdf'
      ],
      uploadPath: 'uploads/receipts',
      enableCompression: true,
      enableThumbnails: true,
      compressionQuality: 85,
      thumbnailSize: { width: 400, height: 400 }
    });
    this.auditLogService = new AuditLogService(em);
  }

  async uploadReceipt(
    fileBuffer: Buffer,
    originalFileName: string,
    mimeType: string,
    organizationId: string,
    uploadedBy: string,
    options: ReceiptUploadOptions
  ): Promise<ReceiptProcessingResult> {
    const startTime = Date.now();
    const warnings: string[] = [];

    try {
      // Upload file using FileUploadService
      const uploadedFile = await this.fileUploadService.uploadFile(
        fileBuffer,
        originalFileName,
        mimeType,
        organizationId,
        uploadedBy,
        options.metadata
      );

      // Create receipt record
      const receipt = this.em.create(Receipt, {
        id: this.generateId(),
        organizationId,
        expenseId: options.expenseId || '',
        uploadedBy,
        fileName: uploadedFile.fileName,
        originalFileName: uploadedFile.originalName,
        filePath: uploadedFile.filePath,
        fileSize: uploadedFile.fileSize,
        mimeType: uploadedFile.mimeType,
        type: options.receiptType,
        status: ReceiptStatus.UPLOADED,
        imageMetadata: {
          width: uploadedFile.metadata.width || 0,
          height: uploadedFile.metadata.height || 0,
          format: uploadedFile.metadata.format || '',
          colorSpace: uploadedFile.metadata.colorSpace || '',
          hasAlpha: uploadedFile.metadata.hasAlpha || false,
          density: uploadedFile.metadata.density,
          orientation: uploadedFile.metadata.orientation,
          quality: uploadedFile.metadata.quality
        },
        thumbnailPath: uploadedFile.thumbnailPath,
        compressedPath: uploadedFile.compressedPath,
        notes: options.description,
        uploadedAt: new Date(),
        updatedAt: new Date()
      });

      // Perform initial validation
      const validationResult = await this.validateReceiptQuality(uploadedFile, fileBuffer);
      receipt.validationResults = validationResult;

      if (validationResult.issues.length > 0) {
        warnings.push(...validationResult.issues.map(issue => issue.description));
      }

      // Check for potential duplicates
      const duplicateAnalysis = await this.analyzeDuplicates(uploadedFile, organizationId, uploadedBy);
      receipt.duplicateAnalysis = duplicateAnalysis;

      if (duplicateAnalysis.isDuplicate) {
        warnings.push(`Potential duplicate detected with confidence ${duplicateAnalysis.confidence}%`);
      }

      await this.em.persistAndFlush(receipt);

      // Log receipt upload
      await this.auditLogService.logAction({
        organizationId,
        userId: uploadedBy,
        userEmail: '',
        action: 'RECEIPT_UPLOADED',
        resource: 'RECEIPT',
        resourceId: receipt.id,
        details: {
          fileName: uploadedFile.fileName,
          originalFileName: uploadedFile.originalName,
          fileSize: uploadedFile.fileSize,
          mimeType: uploadedFile.mimeType,
          receiptType: options.receiptType,
          expenseId: options.expenseId,
          hasWarnings: warnings.length > 0,
          warningCount: warnings.length,
          qualityScore: validationResult.qualityScore,
          isDuplicate: duplicateAnalysis.isDuplicate
        },
        ipAddress: options.metadata?.ipAddress || 'UNKNOWN',
        userAgent: options.metadata?.userAgent || 'UNKNOWN',
        severity: warnings.length > 0 ? 'MEDIUM' : 'LOW',
        category: 'DATA_MODIFICATION',
        success: true
      });

      const processingTime = Date.now() - startTime;

      return {
        receipt,
        warnings,
        processingTime
      };

    } catch (error) {
      // Log failed upload
      await this.auditLogService.logAction({
        organizationId,
        userId: uploadedBy,
        userEmail: '',
        action: 'RECEIPT_UPLOAD_FAILED',
        resource: 'RECEIPT',
        resourceId: 'UNKNOWN',
        details: {
          originalFileName,
          fileSize: fileBuffer.length,
          mimeType,
          error: error.message
        },
        ipAddress: options.metadata?.ipAddress || 'UNKNOWN',
        userAgent: options.metadata?.userAgent || 'UNKNOWN',
        severity: 'HIGH',
        category: 'DATA_MODIFICATION',
        success: false
      });

      throw error;
    }
  }

  async bulkUploadReceipts(
    files: Array<{
      buffer: Buffer;
      originalName: string;
      mimeType: string;
    }>,
    organizationId: string,
    uploadedBy: string,
    options: Omit<ReceiptUploadOptions, 'expenseId'>
  ): Promise<BulkUploadResult> {
    const successful: Receipt[] = [];
    const failed: Array<{ fileName: string; error: string }> = [];
    let totalSize = 0;

    for (const file of files) {
      totalSize += file.buffer.length;
      
      try {
        const result = await this.uploadReceipt(
          file.buffer,
          file.originalName,
          file.mimeType,
          organizationId,
          uploadedBy,
          options
        );
        
        successful.push(result.receipt);
      } catch (error) {
        failed.push({
          fileName: file.originalName,
          error: error.message
        });
      }
    }

    // Log bulk upload summary
    await this.auditLogService.logAction({
      organizationId,
      userId: uploadedBy,
      userEmail: '',
      action: 'BULK_RECEIPT_UPLOAD',
      resource: 'RECEIPT',
      resourceId: 'BULK',
      details: {
        totalFiles: files.length,
        successfulUploads: successful.length,
        failedUploads: failed.length,
        totalSize,
        receiptType: options.receiptType
      },
      ipAddress: options.metadata?.ipAddress || 'UNKNOWN',
      userAgent: options.metadata?.userAgent || 'UNKNOWN',
      severity: failed.length > 0 ? 'MEDIUM' : 'LOW',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return {
      successful,
      failed,
      summary: {
        total: files.length,
        successful: successful.length,
        failed: failed.length,
        totalSize
      }
    };
  }

  async getReceipt(receiptId: string, organizationId: string): Promise<Receipt | null> {
    return await this.em.findOne(Receipt, {
      id: receiptId,
      organizationId
    });
  }

  async getReceiptsForExpense(expenseId: string, organizationId: string): Promise<Receipt[]> {
    return await this.em.find(Receipt, {
      expenseId,
      organizationId
    }, {
      orderBy: { uploadedAt: 'DESC' }
    });
  }

  async deleteReceipt(
    receiptId: string,
    organizationId: string,
    deletedBy: string
  ): Promise<void> {
    const receipt = await this.em.findOne(Receipt, {
      id: receiptId,
      organizationId
    });

    if (!receipt) {
      throw new Error('Receipt not found');
    }

    // Delete associated files
    await this.fileUploadService.deleteFile(receiptId, organizationId, deletedBy);

    // Remove receipt record
    await this.em.removeAndFlush(receipt);

    // Log receipt deletion
    await this.auditLogService.logAction({
      organizationId,
      userId: deletedBy,
      userEmail: '',
      action: 'RECEIPT_DELETED',
      resource: 'RECEIPT',
      resourceId: receiptId,
      details: {
        fileName: receipt.fileName,
        originalFileName: receipt.originalFileName,
        fileSize: receipt.fileSize,
        expenseId: receipt.expenseId
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DATA_MODIFICATION',
      success: true
    });
  }

  async updateReceiptStatus(
    receiptId: string,
    organizationId: string,
    status: ReceiptStatus,
    updatedBy: string,
    notes?: string
  ): Promise<Receipt> {
    const receipt = await this.em.findOne(Receipt, {
      id: receiptId,
      organizationId
    });

    if (!receipt) {
      throw new Error('Receipt not found');
    }

    const previousStatus = receipt.status;
    receipt.status = status;
    receipt.updatedAt = new Date();

    if (notes) {
      receipt.notes = notes;
    }

    if (status === ReceiptStatus.PROCESSED) {
      receipt.processedAt = new Date();
    } else if (status === ReceiptStatus.VERIFIED) {
      receipt.verifiedAt = new Date();
      receipt.verifiedBy = updatedBy;
    }

    await this.em.persistAndFlush(receipt);

    // Log status update
    await this.auditLogService.logAction({
      organizationId,
      userId: updatedBy,
      userEmail: '',
      action: 'RECEIPT_STATUS_UPDATED',
      resource: 'RECEIPT',
      resourceId: receiptId,
      details: {
        previousStatus,
        newStatus: status,
        notes
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'LOW',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return receipt;
  }

  async getReceiptUrl(
    receiptId: string,
    organizationId: string,
    type: 'original' | 'thumbnail' | 'compressed' = 'original'
  ): Promise<string> {
    const receipt = await this.em.findOne(Receipt, {
      id: receiptId,
      organizationId
    });

    if (!receipt) {
      throw new Error('Receipt not found');
    }

    return await this.fileUploadService.getFileUrl(receiptId, type);
  }

  private async validateReceiptQuality(
    uploadedFile: UploadedFile,
    fileBuffer: Buffer
  ): Promise<{
    isValid: boolean;
    issues: Array<{
      type: 'BLURRY' | 'INCOMPLETE' | 'DAMAGED' | 'WRONG_FORMAT' | 'TOO_SMALL';
      severity: 'LOW' | 'MEDIUM' | 'HIGH';
      description: string;
    }>;
    qualityScore: number;
    recommendations: string[];
  }> {
    const issues = [];
    const recommendations = [];
    let qualityScore = 100;

    // Check image dimensions
    if (uploadedFile.metadata.width && uploadedFile.metadata.height) {
      if (uploadedFile.metadata.width < 300 || uploadedFile.metadata.height < 300) {
        issues.push({
          type: 'TOO_SMALL',
          severity: 'HIGH',
          description: 'Image resolution is too low for reliable OCR processing'
        });
        qualityScore -= 30;
        recommendations.push('Use a higher resolution camera or scanner');
      }
    }

    // Check file size vs dimensions (indicator of compression/quality)
    if (uploadedFile.metadata.width && uploadedFile.metadata.height) {
      const expectedSize = uploadedFile.metadata.width * uploadedFile.metadata.height * 0.5; // Rough estimate
      if (uploadedFile.fileSize < expectedSize * 0.1) {
        issues.push({
          type: 'DAMAGED',
          severity: 'MEDIUM',
          description: 'Image appears to be heavily compressed, which may affect OCR accuracy'
        });
        qualityScore -= 20;
        recommendations.push('Try uploading a less compressed version of the image');
      }
    }

    // Check aspect ratio (receipts are typically taller than wide)
    if (uploadedFile.metadata.width && uploadedFile.metadata.height) {
      const aspectRatio = uploadedFile.metadata.width / uploadedFile.metadata.height;
      if (aspectRatio > 1.5) {
        issues.push({
          type: 'WRONG_FORMAT',
          severity: 'LOW',
          description: 'Image appears to be in landscape orientation, which is unusual for receipts'
        });
        qualityScore -= 10;
        recommendations.push('Ensure the receipt is properly oriented (portrait mode)');
      }
    }

    // Additional quality checks could be added here:
    // - Blur detection using image analysis
    // - Brightness/contrast analysis
    // - Text detection to ensure receipt contains readable text

    return {
      isValid: qualityScore >= 50,
      issues,
      qualityScore,
      recommendations
    };
  }

  private async analyzeDuplicates(
    uploadedFile: UploadedFile,
    organizationId: string,
    uploadedBy: string
  ): Promise<{
    isDuplicate: boolean;
    confidence: number;
    similarReceiptIds: string[];
    comparisonMethod: 'IMAGE_HASH' | 'OCR_CONTENT' | 'METADATA';
    analysisDate: Date;
  }> {
    // In a real implementation, this would:
    // 1. Calculate perceptual hash of the image
    // 2. Compare with existing receipt hashes
    // 3. Check file size and metadata similarities
    // 4. Use OCR content comparison for text-based duplicates

    // For now, return a basic analysis
    return {
      isDuplicate: false,
      confidence: 0,
      similarReceiptIds: [],
      comparisonMethod: 'IMAGE_HASH',
      analysisDate: new Date()
    };
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
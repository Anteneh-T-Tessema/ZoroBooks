import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import * as multer from 'multer';
import { ReceiptStorageService } from '../services/ReceiptStorageService';
import { ReceiptType } from '../models/Receipt';

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024, // 15MB limit
    files: 10 // Maximum 10 files per request
  },
  fileFilter: (req, file, cb) => {
    const allowedMimeTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/bmp',
      'image/tiff',
      'application/pdf'
    ];

    if (allowedMimeTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${file.mimetype} is not allowed`));
    }
  }
});

export class ReceiptController {
  private receiptStorageService: ReceiptStorageService;

  constructor(private em: EntityManager) {
    this.receiptStorageService = new ReceiptStorageService(em);
  }

  // Middleware for single file upload
  uploadSingle = upload.single('receipt');

  // Middleware for multiple file upload
  uploadMultiple = upload.array('receipts', 10);

  async uploadReceipt(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { expenseId, receiptType = 'MOBILE_CAPTURE', description } = req.body;
      const uploadedBy = req.user?.id || 'system';

      if (!req.file) {
        res.status(400).json({
          success: false,
          message: 'No file uploaded'
        });
        return;
      }

      const result = await this.receiptStorageService.uploadReceipt(
        req.file.buffer,
        req.file.originalname,
        req.file.mimetype,
        organizationId,
        uploadedBy,
        {
          expenseId,
          receiptType: receiptType as ReceiptType,
          description,
          metadata: {
            ipAddress: req.ip,
            userAgent: req.get('User-Agent'),
            deviceInfo: req.get('X-Device-Info')
          }
        }
      );

      res.status(201).json({
        success: true,
        data: {
          receipt: result.receipt,
          warnings: result.warnings,
          processingTime: result.processingTime
        },
        message: 'Receipt uploaded successfully'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to upload receipt'
      });
    }
  }

  async uploadMultipleReceipts(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const { receiptType = 'MOBILE_CAPTURE', description } = req.body;
      const uploadedBy = req.user?.id || 'system';

      if (!req.files || !Array.isArray(req.files) || req.files.length === 0) {
        res.status(400).json({
          success: false,
          message: 'No files uploaded'
        });
        return;
      }

      const files = req.files.map(file => ({
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype
      }));

      const result = await this.receiptStorageService.bulkUploadReceipts(
        files,
        organizationId,
        uploadedBy,
        {
          receiptType: receiptType as ReceiptType,
          description,
          metadata: {
            ipAddress: req.ip,
            userAgent: req.get('User-Agent'),
            deviceInfo: req.get('X-Device-Info')
          }
        }
      );

      res.status(201).json({
        success: true,
        data: result,
        message: `Bulk upload completed: ${result.summary.successful} successful, ${result.summary.failed} failed`
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to upload receipts'
      });
    }
  }

  async getReceipt(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;

      const receipt = await this.receiptStorageService.getReceipt(receiptId, organizationId);

      if (!receipt) {
        res.status(404).json({
          success: false,
          message: 'Receipt not found'
        });
        return;
      }

      res.json({
        success: true,
        data: receipt,
        message: 'Receipt retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve receipt'
      });
    }
  }

  async getReceiptsForExpense(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, expenseId } = req.params;

      const receipts = await this.receiptStorageService.getReceiptsForExpense(
        expenseId,
        organizationId
      );

      res.json({
        success: true,
        data: receipts,
        message: 'Receipts retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve receipts'
      });
    }
  }

  async deleteReceipt(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;
      const deletedBy = req.user?.id || 'system';

      await this.receiptStorageService.deleteReceipt(receiptId, organizationId, deletedBy);

      res.json({
        success: true,
        message: 'Receipt deleted successfully'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to delete receipt'
      });
    }
  }

  async updateReceiptStatus(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;
      const { status, notes } = req.body;
      const updatedBy = req.user?.id || 'system';

      const receipt = await this.receiptStorageService.updateReceiptStatus(
        receiptId,
        organizationId,
        status,
        updatedBy,
        notes
      );

      res.json({
        success: true,
        data: receipt,
        message: 'Receipt status updated successfully'
      });

    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.message,
        message: 'Failed to update receipt status'
      });
    }
  }

  async getReceiptImage(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId, receiptId } = req.params;
      const { type = 'original' } = req.query;

      const imageUrl = await this.receiptStorageService.getReceiptUrl(
        receiptId,
        organizationId,
        type as 'original' | 'thumbnail' | 'compressed'
      );

      // In a real implementation, this would serve the actual file
      // For now, return the URL
      res.json({
        success: true,
        data: { imageUrl },
        message: 'Receipt image URL retrieved successfully'
      });

    } catch (error) {
      res.status(404).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve receipt image'
      });
    }
  }

  async getReceiptAnalytics(req: Request, res: Response): Promise<void> {
    try {
      const { organizationId } = req.params;
      const {
        startDate,
        endDate,
        employeeId,
        receiptType,
        status
      } = req.query;

      // Build filter conditions
      const whereClause: any = { organizationId };

      if (startDate || endDate) {
        whereClause.uploadedAt = {};
        if (startDate) {
          whereClause.uploadedAt.$gte = new Date(startDate as string);
        }
        if (endDate) {
          whereClause.uploadedAt.$lte = new Date(endDate as string);
        }
      }

      if (employeeId) {
        whereClause.uploadedBy = employeeId;
      }

      if (receiptType) {
        whereClause.type = receiptType;
      }

      if (status) {
        whereClause.status = status;
      }

      // Get receipt statistics
      const [receipts, totalCount] = await this.em.findAndCount('Receipt', whereClause);

      // Calculate analytics
      const analytics = {
        totalReceipts: totalCount,
        totalFileSize: receipts.reduce((sum, receipt) => sum + receipt.fileSize, 0),
        averageFileSize: totalCount > 0 ? receipts.reduce((sum, receipt) => sum + receipt.fileSize, 0) / totalCount : 0,
        receiptsByType: this.groupBy(receipts, 'type'),
        receiptsByStatus: this.groupBy(receipts, 'status'),
        receiptsByMonth: this.groupReceiptsByMonth(receipts),
        qualityMetrics: {
          averageQualityScore: this.calculateAverageQualityScore(receipts),
          receiptsWithIssues: receipts.filter(r => r.validationResults?.issues?.length > 0).length,
          duplicatesDetected: receipts.filter(r => r.duplicateAnalysis?.isDuplicate).length
        },
        processingMetrics: {
          uploadedCount: receipts.filter(r => r.status === 'UPLOADED').length,
          processingCount: receipts.filter(r => r.status === 'PROCESSING').length,
          processedCount: receipts.filter(r => r.status === 'PROCESSED').length,
          failedCount: receipts.filter(r => r.status === 'FAILED').length,
          verifiedCount: receipts.filter(r => r.status === 'VERIFIED').length
        }
      };

      res.json({
        success: true,
        data: analytics,
        message: 'Receipt analytics retrieved successfully'
      });

    } catch (error) {
      res.status(500).json({
        success: false,
        error: error.message,
        message: 'Failed to retrieve receipt analytics'
      });
    }
  }

  private groupBy(array: any[], key: string): Record<string, number> {
    return array.reduce((groups, item) => {
      const value = item[key];
      groups[value] = (groups[value] || 0) + 1;
      return groups;
    }, {});
  }

  private groupReceiptsByMonth(receipts: any[]): Array<{ month: string; count: number }> {
    const monthGroups = receipts.reduce((groups, receipt) => {
      const month = receipt.uploadedAt.toISOString().substring(0, 7); // YYYY-MM
      groups[month] = (groups[month] || 0) + 1;
      return groups;
    }, {});

    return Object.entries(monthGroups)
      .map(([month, count]) => ({ month, count: count as number }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }

  private calculateAverageQualityScore(receipts: any[]): number {
    const receiptsWithScores = receipts.filter(r => r.validationResults?.qualityScore);
    if (receiptsWithScores.length === 0) return 0;

    const totalScore = receiptsWithScores.reduce(
      (sum, receipt) => sum + receipt.validationResults.qualityScore,
      0
    );

    return totalScore / receiptsWithScores.length;
  }
}
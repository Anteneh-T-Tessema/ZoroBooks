import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { PdfGenerationService, PdfGenerationOptions } from '../services/PdfGenerationService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class PdfController {
  private pdfService: PdfGenerationService;

  constructor(private em: EntityManager) {
    this.pdfService = new PdfGenerationService(em);
  }

  /**
   * Generate PDF for an invoice
   * POST /api/pdf/invoice/:invoiceId
   */
  async generateInvoicePdf(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { invoiceId } = req.params;
      const { templateId, download = false, ...options } = req.body;

      const result = await this.pdfService.generateInvoicePdf(
        invoiceId,
        templateId,
        options as PdfGenerationOptions
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error || 'PDF generation failed'
        });
        return;
      }

      // If download is requested, send the PDF as a file
      if (download && result.pdfBuffer) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="invoice-${invoiceId}.pdf"`);
        res.setHeader('Content-Length', result.pdfBuffer.length);
        res.send(result.pdfBuffer);
        return;
      }

      // Otherwise, return metadata
      res.json({
        success: true,
        message: 'PDF generated successfully',
        data: {
          filePath: result.filePath,
          fileSize: result.fileSize,
          generationTime: result.generationTime
        }
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Invoice PDF generated', {
        invoiceId,
        templateId,
        fileSize: result.fileSize,
        generationTime: result.generationTime
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF generation controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Generate PDF from template with custom data
   * POST /api/pdf/template/:templateId
   */
  async generateTemplatePreviewPdf(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { templateId } = req.params;
      const { invoiceData, download = false, ...options } = req.body;

      const result = await this.pdfService.generatePdfFromTemplate(
        templateId,
        invoiceData,
        options as PdfGenerationOptions
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error || 'PDF generation failed'
        });
        return;
      }

      // If download is requested, send the PDF as a file
      if (download && result.pdfBuffer) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="template-preview-${templateId}.pdf"`);
        res.setHeader('Content-Length', result.pdfBuffer.length);
        res.send(result.pdfBuffer);
        return;
      }

      // Otherwise, return the PDF buffer as base64
      res.json({
        success: true,
        message: 'PDF generated successfully',
        data: {
          pdfBase64: result.pdfBuffer?.toString('base64'),
          fileSize: result.fileSize,
          generationTime: result.generationTime
        }
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template PDF generation error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Batch generate PDFs for multiple invoices
   * POST /api/pdf/batch
   */
  async batchGeneratePdfs(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { invoiceIds, templateId, ...options } = req.body;

      const results = await this.pdfService.batchGeneratePdfs(
        invoiceIds,
        templateId,
        options as PdfGenerationOptions
      );

      const successCount = results.filter(r => r.result.success).length;
      const failureCount = results.length - successCount;

      res.json({
        success: true,
        message: `Batch PDF generation completed: ${successCount} successful, ${failureCount} failed`,
        data: {
          results: results.map(r => ({
            invoiceId: r.invoiceId,
            success: r.result.success,
            filePath: r.result.filePath,
            fileSize: r.result.fileSize,
            generationTime: r.result.generationTime,
            error: r.result.error
          })),
          summary: {
            total: results.length,
            successful: successCount,
            failed: failureCount
          }
        }
      });

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'Batch PDF generation completed', {
        totalInvoices: results.length,
        successful: successCount,
        failed: failureCount
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Batch PDF generation error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get PDF generation statistics
   * GET /api/pdf/statistics/:organizationId
   */
  async getPdfStatistics(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { organizationId } = req.params;
      const statistics = await this.pdfService.getPdfStatistics(organizationId);

      res.json({
        success: true,
        data: statistics
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF statistics error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Health check for PDF generation service
   * GET /api/pdf/health
   */
  async healthCheck(req: Request, res: Response): Promise<void> {
    try {
      const health = await this.pdfService.healthCheck();

      res.status(health.status === 'healthy' ? 200 : 503).json({
        success: health.status === 'healthy',
        status: health.status,
        details: health.details
      });

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF health check error', { error });
      res.status(503).json({
        success: false,
        status: 'unhealthy',
        details: {
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      });
    }
  }

  /**
   * Download PDF file
   * GET /api/pdf/download/:invoiceId
   */
  async downloadInvoicePdf(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { invoiceId } = req.params;
      const { templateId } = req.query;

      // Generate PDF if it doesn't exist or if a specific template is requested
      const result = await this.pdfService.generateInvoicePdf(
        invoiceId,
        templateId as string
      );

      if (!result.success || !result.pdfBuffer) {
        res.status(400).json({
          success: false,
          message: result.error || 'PDF generation failed'
        });
        return;
      }

      // Send PDF as download
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="invoice-${invoiceId}.pdf"`);
      res.setHeader('Content-Length', result.pdfBuffer.length);
      res.send(result.pdfBuffer);

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF download error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Preview PDF in browser
   * GET /api/pdf/preview/:invoiceId
   */
  async previewInvoicePdf(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { invoiceId } = req.params;
      const { templateId } = req.query;

      const result = await this.pdfService.generateInvoicePdf(
        invoiceId,
        templateId as string
      );

      if (!result.success || !result.pdfBuffer) {
        res.status(400).json({
          success: false,
          message: result.error || 'PDF generation failed'
        });
        return;
      }

      // Send PDF for inline viewing
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="invoice-${invoiceId}.pdf"`);
      res.setHeader('Content-Length', result.pdfBuffer.length);
      res.send(result.pdfBuffer);

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF preview error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }
}
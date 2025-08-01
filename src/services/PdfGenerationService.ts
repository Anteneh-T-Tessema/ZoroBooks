import { EntityManager } from '@mikro-orm/core';
import { Invoice } from '../models/Invoice';
import { InvoiceTemplate } from '../models/InvoiceTemplate';
import { TemplateService } from './TemplateService';
import puppeteer, { Browser, Page } from 'puppeteer';
import * as fs from 'fs/promises';
import * as path from 'path';
import { logger, LogCategory, LogLevel } from '../utils/logger';
import { pdfStorage } from '../utils/pdfStorage';

export interface PdfGenerationOptions {
  format?: 'A4' | 'Letter' | 'Legal';
  orientation?: 'portrait' | 'landscape';
  margin?: {
    top?: string;
    right?: string;
    bottom?: string;
    left?: string;
  };
  displayHeaderFooter?: boolean;
  headerTemplate?: string;
  footerTemplate?: string;
  printBackground?: boolean;
  scale?: number;
  preferCSSPageSize?: boolean;
}

export interface PdfGenerationResult {
  success: boolean;
  pdfBuffer?: Buffer;
  filePath?: string;
  fileSize?: number;
  generationTime?: number;
  error?: string;
}

export interface InvoicePdfData {
  invoice: {
    id: string;
    number: string;
    date: string;
    dueDate: string;
    status: string;
    subtotal: number;
    taxAmount: number;
    total: number;
    currency: string;
    paymentTerms: string;
    notes?: string;
  };
  customer: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    address: {
      street1: string;
      street2?: string;
      city: string;
      state: string;
      postalCode: string;
      country: string;
    };
  };
  company: {
    name: string;
    address: string;
    phone: string;
    email: string;
    website?: string;
    logo?: string;
    taxId?: string;
  };
  lineItems: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    total: number;
    taxRate: number;
    taxAmount: number;
  }>;
}export 
class PdfGenerationService {
  private browser: Browser | null = null;
  private templateService: TemplateService;

  constructor(private em: EntityManager) {
    this.templateService = new TemplateService(em);
  }

  /**
   * Initialize Puppeteer browser instance
   */
  private async initializeBrowser(): Promise<Browser> {
    if (!this.browser) {
      this.browser = await puppeteer.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--single-process',
          '--disable-gpu'
        ]
      });
    }
    return this.browser;
  }

  /**
   * Generate PDF for an invoice
   */
  async generateInvoicePdf(
    invoiceId: string,
    templateId?: string,
    options: PdfGenerationOptions = {}
  ): Promise<PdfGenerationResult> {
    const startTime = Date.now();

    try {
      // Get invoice with all related data
      const invoice = await this.em.findOne(Invoice, { id: invoiceId }, {
        populate: ['customer', 'organization', 'lineItems', 'template', 'payments']
      });

      if (!invoice) {
        return {
          success: false,
          error: 'Invoice not found'
        };
      }

      // Get template (use provided templateId or invoice's template or default)
      let template: InvoiceTemplate | null = null;
      
      if (templateId) {
        template = await this.templateService.getTemplateById(templateId);
      } else if (invoice.template) {
        template = invoice.template;
      } else {
        template = await this.templateService.getDefaultTemplate(invoice.organization.id);
      }

      if (!template) {
        return {
          success: false,
          error: 'No template found for PDF generation'
        };
      }

      // Prepare invoice data for template
      const invoiceData = this.prepareInvoiceData(invoice);

      // Generate HTML from template
      const html = await this.templateService.generatePreview(template.id, {
        invoice: invoiceData.invoice,
        customer: invoiceData.customer,
        company: invoiceData.company,
        lineItems: invoiceData.lineItems
      });

      // Generate PDF from HTML
      const pdfBuffer = await this.generatePdfFromHtml(html, options);

      // Save PDF file using storage manager
      const fileName = pdfStorage.generateSecureFileName(`invoice-${invoice.invoiceNumber}`);
      const storedInfo = await pdfStorage.storePdf(pdfBuffer, fileName, invoice.organization.id);

      // Update invoice with PDF URL
      invoice.pdfUrl = storedInfo.url;
      await this.em.persistAndFlush(invoice);

      const generationTime = Date.now() - startTime;

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'PDF generated successfully', {
        invoiceId,
        templateId: template.id,
        fileSize: pdfBuffer.length,
        generationTime
      });

      return {
        success: true,
        pdfBuffer,
        filePath: storedInfo.url,
        fileSize: pdfBuffer.length,
        generationTime
      };

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF generation failed', { 
        invoiceId, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'PDF generation failed'
      };
    }
  } 
 /**
   * Generate PDF from HTML string
   */
  private async generatePdfFromHtml(
    html: string,
    options: PdfGenerationOptions = {}
  ): Promise<Buffer> {
    const browser = await this.initializeBrowser();
    const page = await browser.newPage();

    try {
      // Set default options
      const defaultOptions: PdfGenerationOptions = {
        format: 'A4',
        orientation: 'portrait',
        margin: {
          top: '20mm',
          right: '15mm',
          bottom: '20mm',
          left: '15mm'
        },
        displayHeaderFooter: false,
        printBackground: true,
        scale: 1,
        preferCSSPageSize: false
      };

      const finalOptions = { ...defaultOptions, ...options };

      // Set page content
      await page.setContent(html, {
        waitUntil: 'networkidle0',
        timeout: 30000
      });

      // Generate PDF
      const pdfBuffer = await page.pdf({
        format: finalOptions.format as any,
        landscape: finalOptions.orientation === 'landscape',
        margin: finalOptions.margin,
        displayHeaderFooter: finalOptions.displayHeaderFooter,
        headerTemplate: finalOptions.headerTemplate,
        footerTemplate: finalOptions.footerTemplate,
        printBackground: finalOptions.printBackground,
        scale: finalOptions.scale,
        preferCSSPageSize: finalOptions.preferCSSPageSize
      });

      return Buffer.from(pdfBuffer);

    } finally {
      await page.close();
    }
  }

  /**
   * Generate PDF from template directly
   */
  async generatePdfFromTemplate(
    templateId: string,
    invoiceData: InvoicePdfData,
    options: PdfGenerationOptions = {}
  ): Promise<PdfGenerationResult> {
    const startTime = Date.now();

    try {
      // Generate HTML from template
      const html = await this.templateService.generatePreview(templateId, invoiceData);

      // Generate PDF from HTML
      const pdfBuffer = await this.generatePdfFromHtml(html, options);

      const generationTime = Date.now() - startTime;

      return {
        success: true,
        pdfBuffer,
        fileSize: pdfBuffer.length,
        generationTime
      };

    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'Template PDF generation failed', { 
        templateId, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'PDF generation failed'
      };
    }
  }

  /**
   * Batch generate PDFs for multiple invoices
   */
  async batchGeneratePdfs(
    invoiceIds: string[],
    templateId?: string,
    options: PdfGenerationOptions = {}
  ): Promise<Array<{ invoiceId: string; result: PdfGenerationResult }>> {
    const results: Array<{ invoiceId: string; result: PdfGenerationResult }> = [];

    for (const invoiceId of invoiceIds) {
      const result = await this.generateInvoicePdf(invoiceId, templateId, options);
      results.push({ invoiceId, result });
    }

    return results;
  }  /**
 
  * Optimize PDF for email delivery
   */
  async optimizePdfForEmail(pdfBuffer: Buffer): Promise<Buffer> {
    // For now, return the original buffer
    // In a production environment, you might want to compress the PDF
    // or apply other optimizations for email delivery
    return pdfBuffer;
  }

  /**
   * Get PDF generation statistics
   */
  async getPdfStatistics(organizationId: string): Promise<{
    totalPdfsGenerated: number;
    averageGenerationTime: number;
    averageFileSize: number;
    mostUsedTemplate: string | null;
    generationsByMonth: Array<{ month: string; count: number }>;
  }> {
    // This would typically query a PDF generation log table
    // For now, return mock data
    return {
      totalPdfsGenerated: 0,
      averageGenerationTime: 0,
      averageFileSize: 0,
      mostUsedTemplate: null,
      generationsByMonth: []
    };
  }

  /**
   * Prepare invoice data for template rendering
   */
  private prepareInvoiceData(invoice: Invoice): InvoicePdfData {
    return {
      invoice: {
        id: invoice.id,
        number: invoice.invoiceNumber,
        date: invoice.issueDate.toLocaleDateString(),
        dueDate: invoice.dueDate.toLocaleDateString(),
        status: invoice.status,
        subtotal: invoice.subtotal,
        taxAmount: invoice.taxAmount,
        total: invoice.total,
        currency: invoice.currency,
        paymentTerms: invoice.paymentTerms,
        notes: invoice.notes
      },
      customer: {
        id: invoice.customer.id,
        name: invoice.customer.companyName || invoice.customer.contactName,
        email: invoice.customer.email,
        phone: invoice.customer.phone,
        address: {
          street1: invoice.customer.billingAddress.street1,
          street2: invoice.customer.billingAddress.street2,
          city: invoice.customer.billingAddress.city,
          state: invoice.customer.billingAddress.state,
          postalCode: invoice.customer.billingAddress.postalCode,
          country: invoice.customer.billingAddress.country
        }
      },
      company: {
        name: invoice.organization.name,
        address: '123 Company Street\nBusiness City, BC 12345', // This would come from organization settings
        phone: '(555) 123-4567',
        email: 'info@company.com',
        website: 'www.company.com'
      },
      lineItems: invoice.lineItems.getItems().map(item => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: item.total,
        taxRate: item.taxRate,
        taxAmount: item.total * item.taxRate
      }))
    };
  }



  /**
   * Clean up browser resources
   */
  async cleanup(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  /**
   * Health check for PDF generation service
   */
  async healthCheck(): Promise<{ status: 'healthy' | 'unhealthy'; details: any }> {
    try {
      const browser = await this.initializeBrowser();
      const page = await browser.newPage();
      
      // Test basic PDF generation
      await page.setContent('<html><body><h1>Health Check</h1></body></html>');
      const testPdf = await page.pdf({ format: 'A4' });
      await page.close();

      return {
        status: 'healthy',
        details: {
          browserReady: true,
          testPdfSize: testPdf.length,
          timestamp: new Date().toISOString()
        }
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        details: {
          error: error instanceof Error ? error.message : 'Unknown error',
          timestamp: new Date().toISOString()
        }
      };
    }
  }
}
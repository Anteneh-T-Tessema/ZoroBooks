import { Request, Response } from "express";
import { EntityManager } from "@mikro-orm/core";
import {
  CustomerPortalService,
  InvoiceStatus,
  ProfileUpdateRequest,
} from "../services/CustomerPortalService";
import { validationResult } from "express-validator";
import { logger, LogCategory, LogLevel } from "../utils/logger";

export class CustomerPortalController {
  private portalService: CustomerPortalService;

  constructor(private em: EntityManager) {
    this.portalService = new CustomerPortalService(em);
  }

  /**
   * Get customer dashboard
   * GET /api/portal/dashboard/:customerId
   */
  async getDashboard(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;

      const dashboard = await this.portalService.getCustomerDashboard(
        customerId
      );

      res.json({
        success: true,
        data: dashboard,
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Dashboard API error",
        undefined,
        error instanceof Error ? error : undefined
      );

      if (error instanceof Error && error.message === "Customer not found") {
        res.status(404).json({
          success: false,
          message: "Customer not found",
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Get customer profile
   * GET /api/portal/profile/:customerId
   */
  async getProfile(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;

      const profile = await this.portalService.getCustomerProfile(customerId);

      res.json({
        success: true,
        data: profile,
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Profile API error",
        undefined,
        error instanceof Error ? error : undefined
      );

      if (error instanceof Error && error.message === "Customer not found") {
        res.status(404).json({
          success: false,
          message: "Customer not found",
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Update customer profile
   * PUT /api/portal/profile/:customerId
   */
  async updateProfile(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;
      const updates: ProfileUpdateRequest = req.body;

      const result = await this.portalService.updateCustomerProfile(
        customerId,
        updates
      );

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.error,
        });
        return;
      }

      res.json({
        success: true,
        data: result.profile,
        message: "Profile updated successfully",
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Update profile API error",
        undefined,
        error instanceof Error ? error : undefined
      );
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Get customer invoices
   * GET /api/portal/invoices/:customerId
   */
  async getInvoices(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;
      const { status, startDate, endDate, limit = 20, offset = 0 } = req.query;

      const invoices = await this.portalService.getRecentInvoices(
        customerId,
        Number(limit)
      );

      // In a full implementation, this would use the search method with filters
      const filteredInvoices = invoices.filter((invoice) => {
        if (status && invoice.status !== status) return false;
        if (startDate && invoice.issueDate < new Date(startDate as string))
          return false;
        if (endDate && invoice.issueDate > new Date(endDate as string))
          return false;
        return true;
      });

      res.json({
        success: true,
        data: {
          invoices: filteredInvoices.slice(
            Number(offset),
            Number(offset) + Number(limit)
          ),
          pagination: {
            totalCount: filteredInvoices.length,
            limit: Number(limit),
            offset: Number(offset),
            hasMore: filteredInvoices.length > Number(offset) + Number(limit),
          },
        },
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Get invoices API error",
        undefined,
        error instanceof Error ? error : undefined
      );
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Get invoice details
   * GET /api/portal/invoices/:customerId/:invoiceId
   */
  async getInvoiceDetails(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId, invoiceId } = req.params;

      const invoiceDetails = await this.portalService.getInvoiceDetails(
        customerId,
        invoiceId
      );

      res.json({
        success: true,
        data: invoiceDetails,
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Get invoice details API error",
        undefined,
        error instanceof Error ? error : undefined
      );

      if (error instanceof Error && error.message === "Invoice not found") {
        res.status(404).json({
          success: false,
          message: "Invoice not found",
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Get payment history
   * GET /api/portal/payments/:customerId
   */
  async getPaymentHistory(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;
      const { startDate, endDate, limit = 50, offset = 0 } = req.query;

      const paymentHistory = await this.portalService.getPaymentHistory(
        customerId,
        {
          startDate: startDate ? new Date(startDate as string) : undefined,
          endDate: endDate ? new Date(endDate as string) : undefined,
          limit: Number(limit),
          offset: Number(offset),
        }
      );

      res.json({
        success: true,
        data: {
          payments: paymentHistory.payments,
          summary: paymentHistory.summary,
          pagination: {
            totalCount: paymentHistory.totalCount,
            limit: Number(limit),
            offset: Number(offset),
            hasMore: paymentHistory.totalCount > Number(offset) + Number(limit),
          },
        },
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Get payment history API error",
        undefined,
        error instanceof Error ? error : undefined
      );
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Get account balance
   * GET /api/portal/balance/:customerId
   */
  async getAccountBalance(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;

      const accountBalance = await this.portalService.getAccountBalance(
        customerId
      );

      res.json({
        success: true,
        data: accountBalance,
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Get account balance API error",
        undefined,
        error instanceof Error ? error : undefined
      );

      if (error instanceof Error && error.message === "Customer not found") {
        res.status(404).json({
          success: false,
          message: "Customer not found",
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Get portal notifications
   * GET /api/portal/notifications/:customerId
   */
  async getNotifications(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;

      const notifications = await this.portalService.getPortalNotifications(
        customerId
      );

      res.json({
        success: true,
        data: {
          notifications,
          unreadCount: notifications.filter((n) => !n.isRead).length,
        },
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Get notifications API error",
        undefined,
        error instanceof Error ? error : undefined
      );
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Search invoices
   * GET /api/portal/invoices/:customerId/search
   */
  async searchInvoices(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;
      const {
        query,
        status,
        startDate,
        endDate,
        limit = 20,
        offset = 0,
      } = req.query;

      const result = await this.portalService.searchInvoices(
        customerId,
        query as string,
        {
          status: status as InvoiceStatus,
          startDate: startDate ? new Date(startDate as string) : undefined,
          endDate: endDate ? new Date(endDate as string) : undefined,
          limit: Number(limit),
          offset: Number(offset),
        }
      );

      res.json({
        success: true,
        data: {
          invoices: result.invoices,
          pagination: {
            totalCount: result.totalCount,
            limit: Number(limit),
            offset: Number(offset),
            hasMore: result.totalCount > Number(offset) + Number(limit),
          },
        },
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Search invoices API error",
        undefined,
        error instanceof Error ? error : undefined
      );
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Download invoice PDF
   * GET /api/portal/invoices/:customerId/:invoiceId/download
   */
  async downloadInvoice(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId, invoiceId } = req.params;

      // Verify customer has access to this invoice
      const invoiceDetails = await this.portalService.getInvoiceDetails(
        customerId,
        invoiceId
      );

      // In production, this would generate or retrieve the PDF
      // For now, redirect to the PDF service
      res.redirect(`/api/pdf/invoices/${invoiceId}`);
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Download invoice API error",
        undefined,
        error instanceof Error ? error : undefined
      );

      if (error instanceof Error && error.message === "Invoice not found") {
        res.status(404).json({
          success: false,
          message: "Invoice not found",
        });
        return;
      }

      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }

  /**
   * Get dashboard summary only
   * GET /api/portal/summary/:customerId
   */
  async getDashboardSummary(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: errors.array(),
        });
        return;
      }

      const { customerId } = req.params;

      const summary = await this.portalService.getDashboardSummary(customerId);

      res.json({
        success: true,
        data: summary,
      });
    } catch (error) {
      logger.log(
        LogLevel.ERROR,
        LogCategory.API,
        "Get dashboard summary API error",
        undefined,
        error instanceof Error ? error : undefined
      );
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }
}

import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { createAuthRoutes } from './auth';
import { createAccountRoutes } from './accounts';
import { createJournalRoutes } from './journal';
import { createBankRoutes } from './bank';
import { createAIRoutes } from './ai';
import { createReportRoutes } from './reports';
import { createScheduledTaskRoutes } from './scheduledTasks';
import { createCustomerRoutes } from './customerRoutes';
import { createCustomerPortalAuthRoutes } from './customerPortalAuthRoutes';
import { createInvoiceRoutes } from './invoiceRoutes';
import { createTemplateRoutes } from './templateRoutes';
import { createPdfRoutes } from './pdfRoutes';
import { createPaymentRoutes } from './paymentRoutes';
import { createPaymentSecurityRoutes } from './paymentSecurityRoutes';
import { createPaymentProcessingRoutes } from './paymentProcessingRoutes';
import { createInvoiceJournalRoutes } from './invoiceJournalRoutes';
import { createTaxCalculationRoutes } from './taxCalculationRoutes';
import { createEmailNotificationRoutes } from './emailNotificationRoutes';
import { createCustomerCommunicationRoutes } from './customerCommunicationRoutes';
import { createCustomerPortalRoutes } from './customerPortalRoutes';
import { createPortalPaymentRoutes } from './portalPaymentRoutes';
import { createRecurringBillingRoutes } from './recurringBillingRoutes';
import { createAutomatedBillingRoutes } from './automatedBillingRoutes';
import { createInvoiceAnalyticsRoutes } from './invoiceAnalyticsRoutes';
import { createFinancialReportsRoutes } from './financialReportsRoutes';
import { createMonitoringRoutes } from './monitoringRoutes';
import { approvalProcessingRoutes } from './approvalProcessingRoutes';
import { approvalDashboardRoutes } from './approvalDashboardRoutes';
import { policyEngineRoutes } from './policyEngineRoutes';
import { realTimePolicyValidationRoutes } from './realTimePolicyValidationRoutes';
import { ScheduledTaskService } from '../services/ScheduledTaskService';
import { SyncMonitoringService } from '../services/SyncMonitoringService';
import { BankService } from '../services/BankService';

export function createRoutes(em: EntityManager): Router {
  const router = Router();

  // Initialize services for scheduled tasks
  const plaidConfig = {
    clientId: process.env.PLAID_CLIENT_ID || 'test_client_id',
    secret: process.env.PLAID_SECRET || 'test_secret',
    environment: (process.env.PLAID_ENV as 'sandbox' | 'development' | 'production') || 'sandbox'
  };
  const bankService = new BankService(em, plaidConfig);
  const scheduledTaskService = new ScheduledTaskService(em, bankService);
  const syncMonitoringService = new SyncMonitoringService(em);

  // Start the scheduled task service
  scheduledTaskService.start();

  // Mount all route modules
  router.use('/auth', createAuthRoutes(em));
  router.use('/accounts', createAccountRoutes(em));
  router.use('/journal', createJournalRoutes(em));
  router.use('/bank', createBankRoutes(em));
  router.use('/ai', createAIRoutes(em));
  router.use('/reports', createReportRoutes(em));
  router.use('/scheduled-tasks', createScheduledTaskRoutes(em, scheduledTaskService, syncMonitoringService));
  router.use('/customers', createCustomerRoutes(em));
  router.use('/portal/auth', createCustomerPortalAuthRoutes(em));
  router.use('/invoices', createInvoiceRoutes(em));
  router.use('/templates', createTemplateRoutes(em));
  router.use('/pdf', createPdfRoutes(em));
  router.use('/payments', createPaymentRoutes(em));
  router.use('/payments/security', createPaymentSecurityRoutes(em));
  router.use('/payments/processing', createPaymentProcessingRoutes(em));
  router.use('/accounting/journal', createInvoiceJournalRoutes(em));
  router.use('/tax', createTaxCalculationRoutes(em));
  router.use('/notifications', createEmailNotificationRoutes(em));
  router.use('/communications', createCustomerCommunicationRoutes(em));
  router.use('/portal', createCustomerPortalRoutes(em));
  router.use('/portal/payments', createPortalPaymentRoutes(em));
  router.use('/recurring-billing', createRecurringBillingRoutes(em));
  router.use('/automated-billing', createAutomatedBillingRoutes(em));
  router.use('/analytics', createInvoiceAnalyticsRoutes(em));
  router.use('/reports', createFinancialReportsRoutes(em));
  router.use('/monitoring', createMonitoringRoutes(em));
  router.use('/approval-processing', approvalProcessingRoutes);
  router.use('/approval-dashboard', approvalDashboardRoutes);
  router.use('/policy-engine', policyEngineRoutes);

  // Health check endpoint
  router.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      version: '1.0.0'
    });
  });

  // API documentation endpoint
  router.get('/docs', (req, res) => {
    res.json({
      message: 'Aria Finance Core Accounting Engine API',
      version: '1.0.0',
      endpoints: {
        auth: '/api/auth',
        accounts: '/api/accounts',
        journal: '/api/journal',
        bank: '/api/bank',
        ai: '/api/ai',
        reports: '/api/reports',
        scheduledTasks: '/api/scheduled-tasks',
        customers: '/api/customers',
        customerPortalAuth: '/api/portal/auth',
        invoices: '/api/invoices',
        templates: '/api/templates',
        pdf: '/api/pdf',
        payments: '/api/payments',
        paymentSecurity: '/api/payments/security',
        paymentProcessing: '/api/payments/processing',
        invoiceJournal: '/api/accounting/journal',
        taxCalculation: '/api/tax',
        notifications: '/api/notifications',
        communications: '/api/communications',
        customerPortal: '/api/portal',
        portalPayments: '/api/portal/payments',
        recurringBilling: '/api/recurring-billing',
        automatedBilling: '/api/automated-billing',
        analytics: '/api/analytics',
        financialReports: '/api/reports',
        monitoring: '/api/monitoring',
        approvalProcessing: '/api/approval-processing',
        approvalDashboard: '/api/approval-dashboard',
        policyEngine: '/api/policy-engine'
      },
      documentation: 'See README.md for detailed API documentation'
    });
  });

  return router;
}
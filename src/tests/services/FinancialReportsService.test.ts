import { FinancialReportsService, CustomReportFilters } from '../../services/FinancialReportsService';
import { EntityManager, EntityRepository } from '@mikro-orm/core';
import { Invoice } from '../../entities/Invoice';
import { Payment } from '../../entities/Payment';
import { Customer } from '../../entities/Customer';
import { InvoiceLineItem } from '../../entities/InvoiceLineItem';

// Mock MikroORM EntityManager and Repository
const createMockRepository = <T>(): jest.Mocked<EntityRepository<T>> => ({
  find: jest.fn(),
  findOne: jest.fn(),
  findAndCount: jest.fn(),
  count: jest.fn(),
  persist: jest.fn(),
  persistAndFlush: jest.fn(),
  remove: jest.fn(),
  removeAndFlush: jest.fn(),
  flush: jest.fn(),
  nativeInsert: jest.fn(),
  nativeUpdate: jest.fn(),
  nativeDelete: jest.fn(),
  map: jest.fn(),
  getReference: jest.fn(),
  create: jest.fn(),
  assign: jest.fn(),
  populate: jest.fn(),
  findAll: jest.fn(),
  findOneOrFail: jest.fn(),
  getEntityName: jest.fn(),
  canPopulate: jest.fn(),
  qb: jest.fn(),
  createQueryBuilder: jest.fn(),
  aggregate: jest.fn()
} as any);

const createMockEntityManager = (): jest.Mocked<EntityManager> => ({
  getRepository: jest.fn(),
  fork: jest.fn(),
  find: jest.fn(),
  findOne: jest.fn(),
  persist: jest.fn(),
  flush: jest.fn(),
  remove: jest.fn(),
  create: jest.fn(),
  assign: jest.fn(),
  populate: jest.fn()
} as any);

describe('FinancialReportsService', () => {
  let service: FinancialReportsService;
  let mockEm: jest.Mocked<EntityManager>;
  let mockInvoiceRepository: jest.Mocked<EntityRepository<Invoice>>;
  let mockPaymentRepository: jest.Mocked<EntityRepository<Payment>>;
  let mockCustomerRepository: jest.Mocked<EntityRepository<Customer>>;
  let mockLineItemRepository: jest.Mocked<EntityRepository<InvoiceLineItem>>;

  beforeEach(() => {
    mockEm = createMockEntityManager();
    mockInvoiceRepository = createMockRepository<Invoice>();
    mockPaymentRepository = createMockRepository<Payment>();
    mockCustomerRepository = createMockRepository<Customer>();
    mockLineItemRepository = createMockRepository<InvoiceLineItem>();

    mockEm.getRepository.mockImplementation((entity) => {
      if (entity === Invoice) return mockInvoiceRepository as any;
      if (entity === Payment) return mockPaymentRepository as any;
      if (entity === Customer) return mockCustomerRepository as any;
      if (entity === InvoiceLineItem) return mockLineItemRepository as any;
      return {} as any;
    });

    service = new FinancialReportsService(mockEm);
  });

  describe('generateAgedReceivablesReport', () => {
    it('should generate aged receivables report correctly', async () => {
      const mockCustomer: Partial<Customer> = {
        id: 'customer-1',
        companyName: 'Test Company',
        contactName: 'John Doe',
        email: 'john@test.com',
        phone: '555-1234'
      };

      const now = new Date();
      const overdueDate = new Date(now.getTime() - (45 * 24 * 60 * 60 * 1000)); // 45 days ago

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: 'invoice-1',
          customerId: 'customer-1',
          total: 1000,
          status: 'SENT',
          dueDate: overdueDate,
          issueDate: new Date(overdueDate.getTime() - (30 * 24 * 60 * 60 * 1000)),
          customer: mockCustomer as Customer,
          payments: []
        },
        {
          id: 'invoice-2',
          customerId: 'customer-1',
          total: 500,
          status: 'OVERDUE',
          dueDate: new Date(now.getTime() - (100 * 24 * 60 * 60 * 1000)), // 100 days ago
          issueDate: new Date(now.getTime() - (130 * 24 * 60 * 60 * 1000)),
          customer: mockCustomer as Customer,
          payments: []
        }
      ];

      mockInvoiceRepository.find.mockResolvedValue(mockInvoices as Invoice[]);

      const filters: CustomReportFilters = {
        organizationId: 'org-1'
      };

      const result = await service.generateAgedReceivablesReport(filters);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        customerId: 'customer-1',
        customerName: 'Test Company',
        totalOutstanding: 1500,
        over90Days: 500, // Invoice overdue by 100 days
        days31to60: 1000, // Invoice overdue by 45 days
        contactInfo: {
          email: 'john@test.com',
          phone: '555-1234'
        }
      });

      expect(mockInvoiceRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-1',
          status: { $in: ['SENT', 'VIEWED', 'PARTIALLY_PAID', 'OVERDUE'] }
        }),
        { populate: ['customer', 'payments'] }
      );
    });

    it('should handle partially paid invoices correctly', async () => {
      const mockCustomer: Partial<Customer> = {
        id: 'customer-1',
        companyName: 'Test Company',
        contactName: 'John Doe',
        email: 'john@test.com'
      };

      const mockPayments: Partial<Payment>[] = [
        { id: 'payment-1', amount: 300, status: 'COMPLETED' }
      ];

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: 'invoice-1',
          customerId: 'customer-1',
          total: 1000,
          status: 'PARTIALLY_PAID',
          dueDate: new Date(Date.now() - (10 * 24 * 60 * 60 * 1000)), // 10 days overdue
          issueDate: new Date(Date.now() - (40 * 24 * 60 * 60 * 1000)),
          customer: mockCustomer as Customer,
          payments: mockPayments as Payment[]
        }
      ];

      mockInvoiceRepository.find.mockResolvedValue(mockInvoices as Invoice[]);

      const filters: CustomReportFilters = {
        organizationId: 'org-1'
      };

      const result = await service.generateAgedReceivablesReport(filters);

      expect(result).toHaveLength(1);
      expect(result[0].totalOutstanding).toBe(700); // 1000 - 300 paid
      expect(result[0].current).toBe(700); // Outstanding amount in current bucket
    });
  });

  describe('generateSalesAnalysisReport', () => {
    it('should generate sales analysis report correctly', async () => {
      const mockCustomer: Partial<Customer> = {
        id: 'customer-1',
        companyName: 'Test Company',
        contactName: 'John Doe'
      };

      const mockLineItems: Partial<InvoiceLineItem>[] = [
        {
          id: 'item-1',
          description: 'Product A',
          quantity: 2,
          unitPrice: 250,
          total: 500
        },
        {
          id: 'item-2',
          description: 'Product B',
          quantity: 1,
          unitPrice: 500,
          total: 500
        }
      ];

      const mockPayments: Partial<Payment>[] = [
        { id: 'payment-1', amount: 800, status: 'COMPLETED' }
      ];

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: 'invoice-1',
          customerId: 'customer-1',
          total: 1000,
          status: 'PAID',
          issueDate: new Date('2024-07-01'),
          customer: mockCustomer as Customer,
          payments: mockPayments as Payment[],
          lineItems: mockLineItems as InvoiceLineItem[]
        },
        {
          id: 'invoice-2',
          customerId: 'customer-1',
          total: 500,
          status: 'SENT',
          issueDate: new Date('2024-07-15'),
          customer: mockCustomer as Customer,
          payments: [],
          lineItems: [mockLineItems[0]] as InvoiceLineItem[]
        }
      ];

      mockInvoiceRepository.find.mockResolvedValue(mockInvoices as Invoice[]);

      const filters: CustomReportFilters = {
        organizationId: 'org-1',
        startDate: new Date('2024-07-01'),
        endDate: new Date('2024-07-31')
      };

      const result = await service.generateSalesAnalysisReport(filters);

      expect(result.totalSales).toBe(1500);
      expect(result.totalInvoices).toBe(2);
      expect(result.averageInvoiceValue).toBe(750);
      expect(result.paidAmount).toBe(800);
      expect(result.outstandingAmount).toBe(700);
      expect(result.paymentRate).toBeCloseTo(53.33, 1);

      expect(result.topCustomers).toHaveLength(1);
      expect(result.topCustomers[0]).toMatchObject({
        customerId: 'customer-1',
        customerName: 'Test Company',
        totalSales: 1500,
        invoiceCount: 2
      });

      expect(result.topProducts).toHaveLength(2);
      expect(result.topProducts[0].description).toBe('Product A');
      expect(result.topProducts[0].quantity).toBe(3); // 2 + 1 from both invoices
      expect(result.topProducts[0].totalRevenue).toBe(1000); // 500 + 500
    });
  });

  describe('generateCollectionEfficiencyMetrics', () => {
    it('should calculate DSO and collection metrics correctly', async () => {
      const mockPayments: Partial<Payment>[] = [
        {
          id: 'payment-1',
          amount: 1000,
          status: 'COMPLETED',
          processedAt: new Date('2024-07-15')
        }
      ];

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: 'invoice-1',
          total: 1000,
          status: 'PAID',
          issueDate: new Date('2024-07-01'),
          payments: mockPayments as Payment[]
        },
        {
          id: 'invoice-2',
          total: 500,
          status: 'SENT',
          issueDate: new Date('2024-07-10'),
          payments: []
        }
      ];

      mockInvoiceRepository.find.mockResolvedValue(mockInvoices as Invoice[]);

      const filters: CustomReportFilters = {
        organizationId: 'org-1',
        startDate: new Date('2024-07-01'),
        endDate: new Date('2024-07-31')
      };

      const result = await service.generateCollectionEfficiencyMetrics(filters);

      expect(result.dso).toBeGreaterThan(0);
      expect(result.averageCollectionTime).toBe(14); // 15th - 1st = 14 days
      expect(result.collectionRate).toBe(50); // 1 out of 2 invoices paid
      expect(result.agingTrends).toBeDefined();
      expect(result.collectionPerformance).toBeDefined();
    });
  });

  describe('generateCustomReport', () => {
    it('should generate custom report with grouping', async () => {
      const mockCustomer: Partial<Customer> = {
        id: 'customer-1',
        companyName: 'Test Company',
        contactName: 'John Doe'
      };

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: 'invoice-1',
          customerId: 'customer-1',
          total: 1000,
          status: 'PAID',
          issueDate: new Date('2024-07-01'),
          customer: mockCustomer as Customer,
          payments: [{ amount: 1000, status: 'COMPLETED' }] as Payment[]
        },
        {
          id: 'invoice-2',
          customerId: 'customer-1',
          total: 500,
          status: 'SENT',
          issueDate: new Date('2024-07-15'),
          customer: mockCustomer as Customer,
          payments: []
        }
      ];

      mockInvoiceRepository.find.mockResolvedValue(mockInvoices as Invoice[]);

      const filters: CustomReportFilters = {
        organizationId: 'org-1',
        groupBy: 'customer'
      };

      const result = await service.generateCustomReport(filters);

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        group: 'Test Company',
        invoiceCount: 2,
        totalAmount: 1500,
        paidAmount: 1000,
        outstandingAmount: 500
      });
    });

    it('should return raw data when no grouping specified', async () => {
      const mockCustomer: Partial<Customer> = {
        id: 'customer-1',
        companyName: 'Test Company',
        contactName: 'John Doe'
      };

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: 'invoice-1',
          invoiceNumber: 'INV-001',
          customerId: 'customer-1',
          total: 1000,
          status: 'PAID',
          issueDate: new Date('2024-07-01'),
          dueDate: new Date('2024-07-31'),
          customer: mockCustomer as Customer,
          payments: [{ amount: 1000, status: 'COMPLETED' }] as Payment[]
        }
      ];

      mockInvoiceRepository.find.mockResolvedValue(mockInvoices as Invoice[]);

      const filters: CustomReportFilters = {
        organizationId: 'org-1'
      };

      const result = await service.generateCustomReport(filters);

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        invoiceId: 'invoice-1',
        invoiceNumber: 'INV-001',
        customerName: 'Test Company',
        total: 1000,
        paidAmount: 1000,
        outstandingAmount: 0
      });
    });
  });

  describe('exportReport', () => {
    it('should export report to CSV format', async () => {
      const reportData = [
        { customer: 'Test Company', amount: 1000, status: 'PAID' },
        { customer: 'Another Company', amount: 500, status: 'SENT' }
      ];

      const result = await service.exportReport(reportData, { format: 'CSV' });

      expect(result).toBeInstanceOf(Buffer);
      const csvContent = result.toString();
      expect(csvContent).toContain('customer,amount,status');
      expect(csvContent).toContain('Test Company,1000,PAID');
      expect(csvContent).toContain('Another Company,500,SENT');
    });

    it('should handle empty data gracefully', async () => {
      const reportData: any[] = [];

      const result = await service.exportReport(reportData, { format: 'CSV' });

      expect(result).toBeInstanceOf(Buffer);
      expect(result.toString()).toBe('No data available');
    });
  });
});
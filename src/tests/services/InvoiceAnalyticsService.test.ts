import { InvoiceAnalyticsService, AnalyticsFilters } from '../../services/InvoiceAnalyticsService';
import { Repository } from 'typeorm';
import { Invoice } from '../../entities/Invoice';
import { Payment } from '../../entities/Payment';
import { Customer } from '../../entities/Customer';

// Mock TypeORM Repository
const createMockRepository = <T>(): jest.Mocked<Repository<T>> => ({
  createQueryBuilder: jest.fn(),
  find: jest.fn(),
  findOne: jest.fn(),
  save: jest.fn(),
  remove: jest.fn(),
  delete: jest.fn(),
  update: jest.fn(),
  count: jest.fn(),
  manager: {} as any,
  metadata: {} as any,
  target: {} as any,
  queryRunner: {} as any,
  clear: jest.fn(),
  increment: jest.fn(),
  decrement: jest.fn(),
  insert: jest.fn(),
  upsert: jest.fn(),
  findAndCount: jest.fn(),
  findBy: jest.fn(),
  findOneBy: jest.fn(),
  findOneOrFail: jest.fn(),
  findByIds: jest.fn(),
  preload: jest.fn(),
  query: jest.fn(),
  recover: jest.fn(),
  restore: jest.fn(),
  softDelete: jest.fn(),
  softRemove: jest.fn(),
  create: jest.fn(),
  merge: jest.fn(),
  getId: jest.fn(),
  hasId: jest.fn(),
  reload: jest.fn(),
  extend: jest.fn()
});

describe('InvoiceAnalyticsService', () => {
  let service: InvoiceAnalyticsService;
  let mockInvoiceRepository: jest.Mocked<Repository<Invoice>>;
  let mockPaymentRepository: jest.Mocked<Repository<Payment>>;
  let mockCustomerRepository: jest.Mocked<Repository<Customer>>;

  beforeEach(() => {
    mockInvoiceRepository = createMockRepository<Invoice>();
    mockPaymentRepository = createMockRepository<Payment>();
    mockCustomerRepository = createMockRepository<Customer>();

    service = new InvoiceAnalyticsService(
      mockInvoiceRepository,
      mockPaymentRepository,
      mockCustomerRepository
    );
  });

  describe('getInvoiceStatusSummary', () => {
    it('should return correct status summary for invoices', async () => {
      const mockInvoices: Partial<Invoice>[] = [
        { id: '1', status: 'DRAFT', dueDate: new Date('2024-12-31') },
        { id: '2', status: 'SENT', dueDate: new Date('2024-12-31') },
        { id: '3', status: 'PAID', dueDate: new Date('2024-12-31') },
        { id: '4', status: 'OVERDUE', dueDate: new Date('2024-01-01') },
        { id: '5', status: 'SENT', dueDate: new Date('2024-01-01') } // This should be counted as overdue
      ];

      const mockQueryBuilder = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(mockInvoices)
      };

      mockInvoiceRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const filters: AnalyticsFilters = {
        organizationId: 'org-1'
      };

      const result = await service.getInvoiceStatusSummary(filters);

      expect(result).toEqual({
        draft: 1,
        sent: 1,
        viewed: 0,
        paid: 1,
        partiallyPaid: 0,
        overdue: 2, // One OVERDUE + one SENT past due date
        cancelled: 0,
        total: 5
      });

      expect(mockInvoiceRepository.createQueryBuilder).toHaveBeenCalledWith('invoice');
      expect(mockQueryBuilder.where).toHaveBeenCalledWith(
        'invoice.organizationId = :organizationId',
        { organizationId: 'org-1' }
      );
    });

    it('should apply date filters correctly', async () => {
      const mockQueryBuilder = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([])
      };

      mockInvoiceRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const filters: AnalyticsFilters = {
        organizationId: 'org-1',
        startDate: new Date('2024-01-01'),
        endDate: new Date('2024-12-31'),
        customerId: 'customer-1',
        currency: 'USD'
      };

      await service.getInvoiceStatusSummary(filters);

      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'invoice.issueDate >= :startDate',
        { startDate: filters.startDate }
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'invoice.issueDate <= :endDate',
        { endDate: filters.endDate }
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'invoice.customerId = :customerId',
        { customerId: 'customer-1' }
      );
      expect(mockQueryBuilder.andWhere).toHaveBeenCalledWith(
        'invoice.currency = :currency',
        { currency: 'USD' }
      );
    });
  });

  describe('getSalesPerformanceMetrics', () => {
    it('should calculate sales metrics correctly', async () => {
      const mockPayments: Partial<Payment>[] = [
        { id: '1', amount: 1000, status: 'COMPLETED', processedAt: new Date('2024-07-15') },
        { id: '2', amount: 500, status: 'COMPLETED', processedAt: new Date('2024-07-20') }
      ];

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: '1',
          total: 1000,
          status: 'PAID',
          issueDate: new Date('2024-07-01'),
          payments: mockPayments.slice(0, 1) as Payment[]
        },
        {
          id: '2',
          total: 500,
          status: 'PAID',
          issueDate: new Date('2024-07-10'),
          payments: mockPayments.slice(1, 2) as Payment[]
        },
        {
          id: '3',
          total: 750,
          status: 'SENT',
          issueDate: new Date('2024-07-15'),
          payments: []
        }
      ];

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(mockInvoices)
      };

      mockInvoiceRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const filters: AnalyticsFilters = {
        organizationId: 'org-1'
      };

      const result = await service.getSalesPerformanceMetrics(filters);

      expect(result.totalRevenue).toBe(1500); // Sum of completed payments
      expect(result.invoiceCount).toBe(3);
      expect(result.paidInvoices).toBe(2);
      expect(result.averageInvoiceValue).toBe(750); // (1000 + 500 + 750) / 3
      expect(result.paymentRate).toBeCloseTo(66.67, 1); // 2/3 * 100
      expect(result.averagePaymentTime).toBeGreaterThan(0);
    });
  });

  describe('getCustomerPaymentBehavior', () => {
    it('should analyze customer payment behavior correctly', async () => {
      const mockCustomer: Partial<Customer> = {
        id: 'customer-1',
        companyName: 'Test Company',
        contactName: 'John Doe'
      };

      const mockPayments: Partial<Payment>[] = [
        { id: '1', amount: 1000, status: 'COMPLETED', processedAt: new Date('2024-07-15') }
      ];

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: '1',
          customerId: 'customer-1',
          total: 1000,
          status: 'PAID',
          issueDate: new Date('2024-07-01'),
          dueDate: new Date('2024-07-31'),
          customer: mockCustomer as Customer,
          payments: mockPayments as Payment[]
        },
        {
          id: '2',
          customerId: 'customer-1',
          total: 500,
          status: 'SENT',
          issueDate: new Date('2024-07-10'),
          dueDate: new Date('2024-06-01'), // Overdue
          customer: mockCustomer as Customer,
          payments: []
        }
      ];

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(mockInvoices)
      };

      mockInvoiceRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const filters: AnalyticsFilters = {
        organizationId: 'org-1'
      };

      const result = await service.getCustomerPaymentBehavior(filters);

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        customerId: 'customer-1',
        customerName: 'Test Company',
        totalInvoices: 2,
        totalRevenue: 1500,
        paymentRate: 50, // 1 paid out of 2 invoices
        overdueAmount: 500,
        riskScore: 'HIGH' // Due to overdue amount and low payment rate
      });
    });
  });

  describe('getCashFlowForecast', () => {
    it('should generate cash flow forecast correctly', async () => {
      const futureDate1 = new Date();
      futureDate1.setDate(futureDate1.getDate() + 10);
      
      const futureDate2 = new Date();
      futureDate2.setDate(futureDate2.getDate() + 20);

      const mockInvoices: Partial<Invoice>[] = [
        {
          id: '1',
          total: 1000,
          status: 'SENT',
          dueDate: futureDate1,
          payments: []
        },
        {
          id: '2',
          total: 500,
          status: 'VIEWED',
          dueDate: futureDate2,
          payments: []
        }
      ];

      const mockQueryBuilder = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue(mockInvoices)
      };

      mockInvoiceRepository.createQueryBuilder.mockReturnValue(mockQueryBuilder as any);

      const filters: AnalyticsFilters = {
        organizationId: 'org-1'
      };

      const result = await service.getCashFlowForecast(filters, 30);

      expect(result).toHaveLength(30);
      expect(result[0]).toHaveProperty('date');
      expect(result[0]).toHaveProperty('expectedInflow');
      expect(result[0]).toHaveProperty('overdueAmount');
      expect(result[0]).toHaveProperty('projectedInflow');
      expect(result[0]).toHaveProperty('cumulativeFlow');

      // Results should be sorted by date
      for (let i = 1; i < result.length; i++) {
        expect(result[i].date >= result[i - 1].date).toBe(true);
      }
    });
  });
});
import { EntityManager } from '@mikro-orm/core';
import { FinancialReportsService, CustomReportFilters } from './FinancialReportsService';

export interface ReportField {
  id: string;
  name: string;
  label: string;
  type: 'string' | 'number' | 'date' | 'currency' | 'percentage';
  source: 'invoice' | 'customer' | 'payment' | 'calculated';
  aggregation?: 'sum' | 'avg' | 'count' | 'min' | 'max';
  format?: string;
  sortable: boolean;
  filterable: boolean;
}

export interface ReportColumn {
  fieldId: string;
  label?: string;
  width?: number;
  alignment?: 'left' | 'center' | 'right';
  visible: boolean;
  sortOrder?: number;
  sortDirection?: 'ASC' | 'DESC';
}

export interface ReportFilter {
  fieldId: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'starts_with' | 'ends_with' | 
           'greater_than' | 'less_than' | 'between' | 'in' | 'not_in' | 'is_null' | 'is_not_null';
  value: any;
  values?: any[]; // For 'in', 'not_in', 'between' operators
}

export interface ReportGrouping {
  fieldId: string;
  label?: string;
  sortDirection?: 'ASC' | 'DESC';
}

export interface ReportDefinition {
  id?: string;
  name: string;
  description?: string;
  organizationId: string;
  columns: ReportColumn[];
  filters: ReportFilter[];
  grouping?: ReportGrouping;
  sorting: Array<{
    fieldId: string;
    direction: 'ASC' | 'DESC';
  }>;
  limit?: number;
  createdBy?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export class ReportBuilderService {
  private financialReportsService: FinancialReportsService;

  constructor(private em: EntityManager) {
    this.financialReportsService = new FinancialReportsService(em);
  }

  getAvailableFields(): ReportField[] {
    return [
      // Invoice fields
      {
        id: 'invoice.number',
        name: 'invoiceNumber',
        label: 'Invoice Number',
        type: 'string',
        source: 'invoice',
        sortable: true,
        filterable: true
      },
      {
        id: 'invoice.issueDate',
        name: 'issueDate',
        label: 'Issue Date',
        type: 'date',
        source: 'invoice',
        format: 'MM/dd/yyyy',
        sortable: true,
        filterable: true
      },
      {
        id: 'invoice.dueDate',
        name: 'dueDate',
        label: 'Due Date',
        type: 'date',
        source: 'invoice',
        format: 'MM/dd/yyyy',
        sortable: true,
        filterable: true
      },
      {
        id: 'invoice.status',
        name: 'status',
        label: 'Status',
        type: 'string',
        source: 'invoice',
        sortable: true,
        filterable: true
      },
      {
        id: 'invoice.subtotal',
        name: 'subtotal',
        label: 'Subtotal',
        type: 'currency',
        source: 'invoice',
        aggregation: 'sum',
        sortable: true,
        filterable: true
      },
      {
        id: 'invoice.taxAmount',
        name: 'taxAmount',
        label: 'Tax Amount',
        type: 'currency',
        source: 'invoice',
        aggregation: 'sum',
        sortable: true,
        filterable: true
      },
      {
        id: 'invoice.total',
        name: 'total',
        label: 'Total Amount',
        type: 'currency',
        source: 'invoice',
        aggregation: 'sum',
        sortable: true,
        filterable: true
      },
      {
        id: 'invoice.currency',
        name: 'currency',
        label: 'Currency',
        type: 'string',
        source: 'invoice',
        sortable: true,
        filterable: true
      },
      {
        id: 'invoice.paymentTerms',
        name: 'paymentTerms',
        label: 'Payment Terms',
        type: 'string',
        source: 'invoice',
        sortable: true,
        filterable: true
      },

      // Customer fields
      {
        id: 'customer.name',
        name: 'customerName',
        label: 'Customer Name',
        type: 'string',
        source: 'customer',
        sortable: true,
        filterable: true
      },
      {
        id: 'customer.email',
        name: 'customerEmail',
        label: 'Customer Email',
        type: 'string',
        source: 'customer',
        sortable: true,
        filterable: true
      },
      {
        id: 'customer.phone',
        name: 'customerPhone',
        label: 'Customer Phone',
        type: 'string',
        source: 'customer',
        sortable: true,
        filterable: true
      },
      {
        id: 'customer.creditLimit',
        name: 'creditLimit',
        label: 'Credit Limit',
        type: 'currency',
        source: 'customer',
        sortable: true,
        filterable: true
      },

      // Payment fields
      {
        id: 'payment.amount',
        name: 'paidAmount',
        label: 'Paid Amount',
        type: 'currency',
        source: 'payment',
        aggregation: 'sum',
        sortable: true,
        filterable: true
      },
      {
        id: 'payment.processedAt',
        name: 'paymentDate',
        label: 'Payment Date',
        type: 'date',
        source: 'payment',
        format: 'MM/dd/yyyy',
        sortable: true,
        filterable: true
      },
      {
        id: 'payment.processor',
        name: 'paymentProcessor',
        label: 'Payment Processor',
        type: 'string',
        source: 'payment',
        sortable: true,
        filterable: true
      },

      // Calculated fields
      {
        id: 'calculated.outstandingAmount',
        name: 'outstandingAmount',
        label: 'Outstanding Amount',
        type: 'currency',
        source: 'calculated',
        aggregation: 'sum',
        sortable: true,
        filterable: true
      },
      {
        id: 'calculated.daysPastDue',
        name: 'daysPastDue',
        label: 'Days Past Due',
        type: 'number',
        source: 'calculated',
        sortable: true,
        filterable: true
      },
      {
        id: 'calculated.paymentRate',
        name: 'paymentRate',
        label: 'Payment Rate',
        type: 'percentage',
        source: 'calculated',
        format: '0.0%',
        sortable: true,
        filterable: true
      },
      {
        id: 'calculated.daysToPayment',
        name: 'daysToPayment',
        label: 'Days to Payment',
        type: 'number',
        source: 'calculated',
        aggregation: 'avg',
        sortable: true,
        filterable: true
      }
    ];
  }

  async buildReport(definition: ReportDefinition): Promise<any> {
    // Convert report definition to financial reports service filters
    const filters: CustomReportFilters = {
      organizationId: definition.organizationId,
      limit: definition.limit
    };

    // Apply filters from report definition
    definition.filters.forEach(filter => {
      this.applyFilter(filters, filter);
    });

    // Apply sorting
    if (definition.sorting.length > 0) {
      const primarySort = definition.sorting[0];
      filters.sortBy = this.mapFieldToProperty(primarySort.fieldId);
      filters.sortOrder = primarySort.direction;
    }

    // Apply grouping
    if (definition.grouping) {
      filters.groupBy = this.mapGroupingField(definition.grouping.fieldId);
    }

    // Generate the report data
    const reportData = await this.financialReportsService.generateCustomReport(filters);

    // Apply column selection and formatting
    return this.formatReportData(reportData, definition);
  }

  private applyFilter(filters: CustomReportFilters, filter: ReportFilter): void {
    switch (filter.fieldId) {
      case 'invoice.issueDate':
        if (filter.operator === 'between' && filter.values) {
          filters.startDate = new Date(filter.values[0]);
          filters.endDate = new Date(filter.values[1]);
        } else if (filter.operator === 'greater_than') {
          filters.startDate = new Date(filter.value);
        } else if (filter.operator === 'less_than') {
          filters.endDate = new Date(filter.value);
        }
        break;
      
      case 'customer.name':
        if (filter.operator === 'equals') {
          // This would need to be implemented with a customer lookup
          // For now, we'll skip customer name filtering in the base filters
        }
        break;
      
      case 'invoice.status':
        if (filter.operator === 'in' && filter.values) {
          filters.status = filter.values;
        } else if (filter.operator === 'equals') {
          filters.status = [filter.value];
        }
        break;
      
      case 'invoice.currency':
        if (filter.operator === 'equals') {
          filters.currency = filter.value;
        }
        break;
    }
  }

  private mapFieldToProperty(fieldId: string): string {
    const mapping: { [key: string]: string } = {
      'invoice.number': 'invoiceNumber',
      'invoice.issueDate': 'issueDate',
      'invoice.dueDate': 'dueDate',
      'invoice.total': 'total',
      'invoice.status': 'status',
      'customer.name': 'customerName',
      'calculated.outstandingAmount': 'outstandingAmount'
    };
    
    return mapping[fieldId] || 'issueDate';
  }

  private mapGroupingField(fieldId: string): 'customer' | 'month' | 'quarter' | 'year' | undefined {
    const mapping: { [key: string]: 'customer' | 'month' | 'quarter' | 'year' } = {
      'customer.name': 'customer',
      'invoice.issueDate.month': 'month',
      'invoice.issueDate.quarter': 'quarter',
      'invoice.issueDate.year': 'year'
    };
    
    return mapping[fieldId];
  }

  private formatReportData(data: any[], definition: ReportDefinition): any {
    if (!Array.isArray(data)) {
      return data;
    }

    // Get visible columns in order
    const visibleColumns = definition.columns
      .filter(col => col.visible)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));

    // Format each row
    const formattedData = data.map(row => {
      const formattedRow: any = {};
      
      visibleColumns.forEach(column => {
        const field = this.getFieldById(column.fieldId);
        const value = this.extractFieldValue(row, column.fieldId);
        
        formattedRow[column.fieldId] = this.formatValue(value, field);
      });
      
      return formattedRow;
    });

    return {
      columns: visibleColumns.map(col => ({
        id: col.fieldId,
        label: col.label || this.getFieldById(col.fieldId)?.label,
        type: this.getFieldById(col.fieldId)?.type,
        width: col.width,
        alignment: col.alignment || 'left'
      })),
      data: formattedData,
      totalRows: formattedData.length,
      generatedAt: new Date().toISOString()
    };
  }

  private getFieldById(fieldId: string): ReportField | undefined {
    return this.getAvailableFields().find(field => field.id === fieldId);
  }

  private extractFieldValue(row: any, fieldId: string): any {
    const mapping: { [key: string]: string } = {
      'invoice.number': 'invoiceNumber',
      'invoice.issueDate': 'issueDate',
      'invoice.dueDate': 'dueDate',
      'invoice.status': 'status',
      'invoice.total': 'total',
      'invoice.subtotal': 'subtotal',
      'invoice.taxAmount': 'taxAmount',
      'invoice.currency': 'currency',
      'customer.name': 'customerName',
      'customer.email': 'customerEmail',
      'payment.amount': 'paidAmount',
      'calculated.outstandingAmount': 'outstandingAmount',
      'calculated.daysPastDue': 'daysPastDue'
    };

    const propertyName = mapping[fieldId] || fieldId;
    return row[propertyName];
  }

  private formatValue(value: any, field?: ReportField): any {
    if (value === null || value === undefined) {
      return '';
    }

    if (!field) {
      return value;
    }

    switch (field.type) {
      case 'currency':
        return typeof value === 'number' ? `$${value.toFixed(2)}` : value;
      
      case 'percentage':
        return typeof value === 'number' ? `${(value * 100).toFixed(1)}%` : value;
      
      case 'date':
        if (value instanceof Date) {
          return value.toLocaleDateString();
        } else if (typeof value === 'string') {
          return new Date(value).toLocaleDateString();
        }
        return value;
      
      case 'number':
        return typeof value === 'number' ? value.toLocaleString() : value;
      
      default:
        return value;
    }
  }

  async saveReportDefinition(definition: ReportDefinition): Promise<string> {
    // In a real implementation, this would save to a database table
    // For now, we'll return a mock ID
    const reportId = `report_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    console.log('Saving report definition:', {
      id: reportId,
      name: definition.name,
      columns: definition.columns.length,
      filters: definition.filters.length
    });
    
    return reportId;
  }

  async loadReportDefinition(reportId: string): Promise<ReportDefinition | null> {
    // In a real implementation, this would load from a database table
    // For now, we'll return a sample definition
    return {
      id: reportId,
      name: 'Sample Report',
      description: 'A sample report definition',
      organizationId: 'org-1',
      columns: [
        {
          fieldId: 'invoice.number',
          label: 'Invoice #',
          visible: true,
          sortOrder: 1,
          alignment: 'left'
        },
        {
          fieldId: 'customer.name',
          label: 'Customer',
          visible: true,
          sortOrder: 2,
          alignment: 'left'
        },
        {
          fieldId: 'invoice.total',
          label: 'Amount',
          visible: true,
          sortOrder: 3,
          alignment: 'right'
        }
      ],
      filters: [],
      sorting: [
        {
          fieldId: 'invoice.issueDate',
          direction: 'DESC'
        }
      ]
    };
  }

  async deleteReportDefinition(reportId: string): Promise<boolean> {
    // In a real implementation, this would delete from a database table
    console.log('Deleting report definition:', reportId);
    return true;
  }

  async listReportDefinitions(organizationId: string): Promise<ReportDefinition[]> {
    // In a real implementation, this would query a database table
    // For now, we'll return sample definitions
    return [
      {
        id: 'report-1',
        name: 'Outstanding Invoices',
        description: 'All unpaid invoices with customer details',
        organizationId,
        columns: [],
        filters: [],
        sorting: [],
        createdAt: new Date('2024-01-15'),
        updatedAt: new Date('2024-01-15')
      },
      {
        id: 'report-2',
        name: 'Monthly Sales Summary',
        description: 'Sales performance by month',
        organizationId,
        columns: [],
        filters: [],
        sorting: [],
        createdAt: new Date('2024-02-01'),
        updatedAt: new Date('2024-02-01')
      }
    ];
  }
}
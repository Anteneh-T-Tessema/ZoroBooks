import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { Express } from 'express';

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Aria Finance Invoicing & Billing System API',
      version: '1.0.0',
      description: `
        Comprehensive invoicing and billing system API that integrates with the Aria Finance Core Accounting Engine.
        
        ## Features
        - Invoice management with customizable templates
        - Multi-gateway payment processing (Stripe, PayPal, Square)
        - Customer portal with secure authentication
        - Automated recurring billing
        - Multi-currency support with real-time exchange rates
        - Tax calculation based on jurisdiction
        - Comprehensive analytics and reporting
        - Email notifications and customer communication
        
        ## Authentication
        All API endpoints require authentication using Bearer tokens. Include the token in the Authorization header:
        \`Authorization: Bearer <your-token>\`
        
        ## Rate Limiting
        API requests are rate-limited to prevent abuse. Current limits:
        - 1000 requests per hour for authenticated users
        - 100 requests per hour for unauthenticated requests
        
        ## Error Handling
        The API uses standard HTTP status codes and returns detailed error information in JSON format.
        
        ## Pagination
        List endpoints support pagination using \`page\` and \`limit\` query parameters.
        Default page size is 20, maximum is 100.
      `,
      contact: {
        name: 'Aria Finance Support',
        email: 'support@ariafinance.com',
        url: 'https://docs.ariafinance.com'
      },
      license: {
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT'
      }
    },
    servers: [
      {
        url: 'http://localhost:3000/api/v1',
        description: 'Development server'
      },
      {
        url: 'https://api.ariafinance.com/v1',
        description: 'Production server'
      },
      {
        url: 'https://staging-api.ariafinance.com/v1',
        description: 'Staging server'
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'JWT token obtained from the authentication endpoint'
        }
      },
      schemas: {
        // Error schemas
        Error: {
          type: 'object',
          required: ['success', 'error'],
          properties: {
            success: {
              type: 'boolean',
              example: false
            },
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: {
                code: {
                  type: 'string',
                  example: 'VALIDATION_ERROR'
                },
                message: {
                  type: 'string',
                  example: 'Invalid request data'
                },
                details: {
                  type: 'string',
                  example: 'Email field is required'
                },
                timestamp: {
                  type: 'string',
                  format: 'date-time',
                  example: '2024-07-30T10:30:00Z'
                },
                requestId: {
                  type: 'string',
                  example: 'req_1234567890'
                }
              }
            }
          }
        },
        
        // Success response wrapper
        SuccessResponse: {
          type: 'object',
          required: ['success', 'data'],
          properties: {
            success: {
              type: 'boolean',
              example: true
            },
            data: {
              type: 'object',
              description: 'Response data varies by endpoint'
            }
          }
        },

        // Pagination
        PaginationMeta: {
          type: 'object',
          properties: {
            page: {
              type: 'integer',
              example: 1
            },
            limit: {
              type: 'integer',
              example: 20
            },
            total: {
              type: 'integer',
              example: 150
            },
            totalPages: {
              type: 'integer',
              example: 8
            },
            hasNext: {
              type: 'boolean',
              example: true
            },
            hasPrev: {
              type: 'boolean',
              example: false
            }
          }
        },

        // Core entities
        Customer: {
          type: 'object',
          required: ['id', 'organizationId', 'customerNumber', 'contactName', 'email'],
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174000'
            },
            organizationId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174001'
            },
            customerNumber: {
              type: 'string',
              example: 'CUST-001'
            },
            companyName: {
              type: 'string',
              nullable: true,
              example: 'Acme Corporation'
            },
            contactName: {
              type: 'string',
              example: 'John Doe'
            },
            email: {
              type: 'string',
              format: 'email',
              example: 'john.doe@acme.com'
            },
            phone: {
              type: 'string',
              nullable: true,
              example: '+1-555-123-4567'
            },
            billingAddress: {
              $ref: '#/components/schemas/Address'
            },
            shippingAddress: {
              $ref: '#/components/schemas/Address',
              nullable: true
            },
            paymentTerms: {
              type: 'string',
              example: 'Net 30'
            },
            creditLimit: {
              type: 'number',
              nullable: true,
              example: 10000.00
            },
            taxExempt: {
              type: 'boolean',
              example: false
            },
            taxId: {
              type: 'string',
              nullable: true,
              example: '12-3456789'
            },
            currency: {
              type: 'string',
              example: 'USD'
            },
            portalAccess: {
              type: 'boolean',
              example: true
            },
            createdAt: {
              type: 'string',
              format: 'date-time',
              example: '2024-01-15T10:30:00Z'
            },
            updatedAt: {
              type: 'string',
              format: 'date-time',
              example: '2024-01-15T10:30:00Z'
            }
          }
        },

        Address: {
          type: 'object',
          required: ['street1', 'city', 'state', 'postalCode', 'country'],
          properties: {
            street1: {
              type: 'string',
              example: '123 Main Street'
            },
            street2: {
              type: 'string',
              nullable: true,
              example: 'Suite 100'
            },
            city: {
              type: 'string',
              example: 'New York'
            },
            state: {
              type: 'string',
              example: 'NY'
            },
            postalCode: {
              type: 'string',
              example: '10001'
            },
            country: {
              type: 'string',
              example: 'US'
            }
          }
        },

        Invoice: {
          type: 'object',
          required: ['id', 'invoiceNumber', 'customerId', 'organizationId', 'status', 'issueDate', 'dueDate', 'total'],
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174002'
            },
            invoiceNumber: {
              type: 'string',
              example: 'INV-2024-001'
            },
            customerId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174000'
            },
            organizationId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174001'
            },
            status: {
              type: 'string',
              enum: ['DRAFT', 'SENT', 'VIEWED', 'PAID', 'PARTIALLY_PAID', 'OVERDUE', 'CANCELLED'],
              example: 'SENT'
            },
            issueDate: {
              type: 'string',
              format: 'date',
              example: '2024-07-30'
            },
            dueDate: {
              type: 'string',
              format: 'date',
              example: '2024-08-29'
            },
            subtotal: {
              type: 'number',
              format: 'decimal',
              example: 1000.00
            },
            taxAmount: {
              type: 'number',
              format: 'decimal',
              example: 80.00
            },
            total: {
              type: 'number',
              format: 'decimal',
              example: 1080.00
            },
            currency: {
              type: 'string',
              example: 'USD'
            },
            exchangeRate: {
              type: 'number',
              nullable: true,
              example: 1.0
            },
            paymentTerms: {
              type: 'string',
              example: 'Net 30'
            },
            notes: {
              type: 'string',
              nullable: true,
              example: 'Thank you for your business!'
            },
            lineItems: {
              type: 'array',
              items: {
                $ref: '#/components/schemas/InvoiceLineItem'
              }
            },
            payments: {
              type: 'array',
              items: {
                $ref: '#/components/schemas/Payment'
              }
            },
            customer: {
              $ref: '#/components/schemas/Customer'
            },
            createdAt: {
              type: 'string',
              format: 'date-time',
              example: '2024-07-30T10:30:00Z'
            },
            updatedAt: {
              type: 'string',
              format: 'date-time',
              example: '2024-07-30T10:30:00Z'
            }
          }
        },

        InvoiceLineItem: {
          type: 'object',
          required: ['id', 'description', 'quantity', 'unitPrice', 'total'],
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174003'
            },
            description: {
              type: 'string',
              example: 'Professional Services'
            },
            quantity: {
              type: 'number',
              format: 'decimal',
              example: 10.0
            },
            unitPrice: {
              type: 'number',
              format: 'decimal',
              example: 100.00
            },
            taxRate: {
              type: 'number',
              format: 'decimal',
              example: 0.08
            },
            total: {
              type: 'number',
              format: 'decimal',
              example: 1000.00
            },
            accountId: {
              type: 'string',
              format: 'uuid',
              nullable: true,
              example: '123e4567-e89b-12d3-a456-426614174004'
            }
          }
        },

        Payment: {
          type: 'object',
          required: ['id', 'invoiceId', 'customerId', 'organizationId', 'amount', 'status'],
          properties: {
            id: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174005'
            },
            invoiceId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174002'
            },
            customerId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174000'
            },
            organizationId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174001'
            },
            amount: {
              type: 'number',
              format: 'decimal',
              example: 1080.00
            },
            currency: {
              type: 'string',
              example: 'USD'
            },
            paymentMethod: {
              $ref: '#/components/schemas/PaymentMethod'
            },
            paymentProcessor: {
              type: 'string',
              example: 'stripe'
            },
            processorTransactionId: {
              type: 'string',
              example: 'txn_1234567890'
            },
            status: {
              type: 'string',
              enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'],
              example: 'COMPLETED'
            },
            processedAt: {
              type: 'string',
              format: 'date-time',
              nullable: true,
              example: '2024-07-30T10:30:00Z'
            },
            journalEntryId: {
              type: 'string',
              format: 'uuid',
              nullable: true,
              example: '123e4567-e89b-12d3-a456-426614174006'
            },
            createdAt: {
              type: 'string',
              format: 'date-time',
              example: '2024-07-30T10:30:00Z'
            },
            updatedAt: {
              type: 'string',
              format: 'date-time',
              example: '2024-07-30T10:30:00Z'
            }
          }
        },

        PaymentMethod: {
          type: 'object',
          required: ['type'],
          properties: {
            type: {
              type: 'string',
              enum: ['CREDIT_CARD', 'ACH', 'PAYPAL', 'WIRE_TRANSFER'],
              example: 'CREDIT_CARD'
            },
            last4: {
              type: 'string',
              nullable: true,
              example: '1234'
            },
            brand: {
              type: 'string',
              nullable: true,
              example: 'Visa'
            },
            expiryMonth: {
              type: 'integer',
              nullable: true,
              example: 12
            },
            expiryYear: {
              type: 'integer',
              nullable: true,
              example: 2025
            }
          }
        },

        // Analytics schemas
        InvoiceStatusSummary: {
          type: 'object',
          properties: {
            draft: {
              type: 'integer',
              example: 5
            },
            sent: {
              type: 'integer',
              example: 15
            },
            viewed: {
              type: 'integer',
              example: 8
            },
            paid: {
              type: 'integer',
              example: 25
            },
            partiallyPaid: {
              type: 'integer',
              example: 3
            },
            overdue: {
              type: 'integer',
              example: 7
            },
            cancelled: {
              type: 'integer',
              example: 2
            },
            total: {
              type: 'integer',
              example: 65
            }
          }
        },

        SalesPerformanceMetrics: {
          type: 'object',
          properties: {
            totalRevenue: {
              type: 'number',
              format: 'decimal',
              example: 125000.00
            },
            averageInvoiceValue: {
              type: 'number',
              format: 'decimal',
              example: 1923.08
            },
            invoiceCount: {
              type: 'integer',
              example: 65
            },
            paidInvoices: {
              type: 'integer',
              example: 28
            },
            paymentRate: {
              type: 'number',
              format: 'decimal',
              example: 43.08
            },
            averagePaymentTime: {
              type: 'number',
              format: 'decimal',
              example: 18.5
            },
            monthlyGrowth: {
              type: 'number',
              format: 'decimal',
              example: 12.5
            }
          }
        },

        CustomerPaymentBehavior: {
          type: 'object',
          properties: {
            customerId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174000'
            },
            customerName: {
              type: 'string',
              example: 'Acme Corporation'
            },
            totalInvoices: {
              type: 'integer',
              example: 12
            },
            totalRevenue: {
              type: 'number',
              format: 'decimal',
              example: 25000.00
            },
            averagePaymentTime: {
              type: 'number',
              format: 'decimal',
              example: 22.3
            },
            paymentRate: {
              type: 'number',
              format: 'decimal',
              example: 83.33
            },
            overdueAmount: {
              type: 'number',
              format: 'decimal',
              example: 2500.00
            },
            riskScore: {
              type: 'string',
              enum: ['LOW', 'MEDIUM', 'HIGH'],
              example: 'MEDIUM'
            }
          }
        },

        CashFlowForecast: {
          type: 'object',
          properties: {
            date: {
              type: 'string',
              format: 'date',
              example: '2024-08-15'
            },
            expectedInflow: {
              type: 'number',
              format: 'decimal',
              example: 5000.00
            },
            overdueAmount: {
              type: 'number',
              format: 'decimal',
              example: 1200.00
            },
            projectedInflow: {
              type: 'number',
              format: 'decimal',
              example: 5360.00
            },
            cumulativeFlow: {
              type: 'number',
              format: 'decimal',
              example: 15360.00
            }
          }
        },

        // Request schemas
        CreateCustomerRequest: {
          type: 'object',
          required: ['contactName', 'email', 'billingAddress'],
          properties: {
            companyName: {
              type: 'string',
              example: 'Acme Corporation'
            },
            contactName: {
              type: 'string',
              example: 'John Doe'
            },
            email: {
              type: 'string',
              format: 'email',
              example: 'john.doe@acme.com'
            },
            phone: {
              type: 'string',
              example: '+1-555-123-4567'
            },
            billingAddress: {
              $ref: '#/components/schemas/Address'
            },
            shippingAddress: {
              $ref: '#/components/schemas/Address'
            },
            paymentTerms: {
              type: 'string',
              example: 'Net 30'
            },
            creditLimit: {
              type: 'number',
              example: 10000.00
            },
            taxExempt: {
              type: 'boolean',
              example: false
            },
            taxId: {
              type: 'string',
              example: '12-3456789'
            },
            currency: {
              type: 'string',
              example: 'USD'
            },
            portalAccess: {
              type: 'boolean',
              example: true
            }
          }
        },

        CreateInvoiceRequest: {
          type: 'object',
          required: ['customerId', 'lineItems'],
          properties: {
            customerId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174000'
            },
            issueDate: {
              type: 'string',
              format: 'date',
              example: '2024-07-30'
            },
            dueDate: {
              type: 'string',
              format: 'date',
              example: '2024-08-29'
            },
            paymentTerms: {
              type: 'string',
              example: 'Net 30'
            },
            currency: {
              type: 'string',
              example: 'USD'
            },
            notes: {
              type: 'string',
              example: 'Thank you for your business!'
            },
            lineItems: {
              type: 'array',
              items: {
                type: 'object',
                required: ['description', 'quantity', 'unitPrice'],
                properties: {
                  description: {
                    type: 'string',
                    example: 'Professional Services'
                  },
                  quantity: {
                    type: 'number',
                    example: 10.0
                  },
                  unitPrice: {
                    type: 'number',
                    example: 100.00
                  },
                  taxRate: {
                    type: 'number',
                    example: 0.08
                  },
                  accountId: {
                    type: 'string',
                    format: 'uuid',
                    example: '123e4567-e89b-12d3-a456-426614174004'
                  }
                }
              }
            }
          }
        },

        ProcessPaymentRequest: {
          type: 'object',
          required: ['invoiceId', 'amount', 'paymentMethod'],
          properties: {
            invoiceId: {
              type: 'string',
              format: 'uuid',
              example: '123e4567-e89b-12d3-a456-426614174002'
            },
            amount: {
              type: 'number',
              format: 'decimal',
              example: 1080.00
            },
            currency: {
              type: 'string',
              example: 'USD'
            },
            paymentMethod: {
              type: 'object',
              required: ['type'],
              properties: {
                type: {
                  type: 'string',
                  enum: ['CREDIT_CARD', 'ACH', 'PAYPAL'],
                  example: 'CREDIT_CARD'
                },
                token: {
                  type: 'string',
                  example: 'tok_1234567890'
                },
                saveMethod: {
                  type: 'boolean',
                  example: false
                }
              }
            },
            description: {
              type: 'string',
              example: 'Payment for Invoice INV-2024-001'
            }
          }
        }
      }
    },
    security: [
      {
        bearerAuth: []
      }
    ],
    tags: [
      {
        name: 'Authentication',
        description: 'User authentication and authorization'
      },
      {
        name: 'Customers',
        description: 'Customer management operations'
      },
      {
        name: 'Invoices',
        description: 'Invoice creation and management'
      },
      {
        name: 'Payments',
        description: 'Payment processing and management'
      },
      {
        name: 'Templates',
        description: 'Invoice template management'
      },
      {
        name: 'Analytics',
        description: 'Invoice and sales analytics'
      },
      {
        name: 'Reports',
        description: 'Financial reporting and analysis'
      },
      {
        name: 'Notifications',
        description: 'Email and communication management'
      },
      {
        name: 'Customer Portal',
        description: 'Customer portal operations'
      },
      {
        name: 'Recurring Billing',
        description: 'Automated recurring billing'
      },
      {
        name: 'Tax Calculation',
        description: 'Tax calculation and management'
      }
    ]
  },
  apis: [
    './src/routes/*.ts',
    './src/controllers/*.ts'
  ]
};

const specs = swaggerJsdoc(options);

export const setupSwagger = (app: Express): void => {
  // Swagger UI options
  const swaggerUiOptions = {
    explorer: true,
    swaggerOptions: {
      docExpansion: 'none',
      filter: true,
      showRequestDuration: true,
      tryItOutEnabled: true,
      requestInterceptor: (req: any) => {
        // Add default headers
        req.headers['Content-Type'] = 'application/json';
        return req;
      }
    },
    customCss: `
      .swagger-ui .topbar { display: none }
      .swagger-ui .info { margin: 20px 0 }
      .swagger-ui .scheme-container { background: #fafafa; padding: 10px; border-radius: 4px; }
    `,
    customSiteTitle: 'Aria Finance API Documentation'
  };

  // Serve Swagger UI
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(specs, swaggerUiOptions));
  
  // Serve raw OpenAPI spec
  app.get('/api/docs.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(specs);
  });

  // API documentation landing page
  app.get('/api', (req, res) => {
    res.json({
      message: 'Aria Finance Invoicing & Billing System API',
      version: '1.0.0',
      documentation: {
        interactive: '/api/docs',
        openapi: '/api/docs.json',
        postman: '/api/postman.json'
      },
      endpoints: {
        authentication: '/api/v1/auth',
        customers: '/api/v1/customers',
        invoices: '/api/v1/invoices',
        payments: '/api/v1/payments',
        templates: '/api/v1/templates',
        analytics: '/api/v1/analytics',
        reports: '/api/v1/reports',
        notifications: '/api/v1/notifications',
        portal: '/api/v1/portal',
        recurringBilling: '/api/v1/recurring-billing',
        taxCalculation: '/api/v1/tax'
      },
      support: {
        email: 'support@ariafinance.com',
        documentation: 'https://docs.ariafinance.com',
        status: 'https://status.ariafinance.com'
      }
    });
  });
};

export { specs as swaggerSpecs };
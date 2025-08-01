import { Express, Request, Response } from 'express';
import { sdkExamples, postmanCollection } from '../docs/sdk-examples';
import { swaggerSpecs } from '../config/swagger';

export interface ApiEndpoint {
  method: string;
  path: string;
  summary: string;
  description: string;
  tags: string[];
  parameters?: ApiParameter[];
  requestBody?: ApiRequestBody;
  responses: ApiResponse[];
  examples: ApiExample[];
}

export interface ApiParameter {
  name: string;
  in: 'query' | 'path' | 'header';
  required: boolean;
  type: string;
  description: string;
  example?: any;
}

export interface ApiRequestBody {
  contentType: string;
  schema: any;
  example: any;
  description: string;
}

export interface ApiResponse {
  statusCode: number;
  description: string;
  schema?: any;
  example?: any;
}

export interface ApiExample {
  language: string;
  title: string;
  code: string;
}

export class ApiDocumentationService {
  private endpoints: Map<string, ApiEndpoint> = new Map();

  constructor() {
    this.initializeEndpoints();
  }

  private initializeEndpoints(): void {
    // Customer endpoints
    this.addEndpoint({
      method: 'POST',
      path: '/customers',
      summary: 'Create a new customer',
      description: 'Creates a new customer with billing information and payment terms.',
      tags: ['Customers'],
      requestBody: {
        contentType: 'application/json',
        description: 'Customer information',
        schema: {
          $ref: '#/components/schemas/CreateCustomerRequest'
        },
        example: {
          companyName: 'Acme Corporation',
          contactName: 'John Doe',
          email: 'john.doe@acme.com',
          phone: '+1-555-123-4567',
          billingAddress: {
            street1: '123 Main Street',
            city: 'New York',
            state: 'NY',
            postalCode: '10001',
            country: 'US'
          },
          paymentTerms: 'Net 30',
          creditLimit: 10000.00,
          currency: 'USD'
        }
      },
      responses: [
        {
          statusCode: 201,
          description: 'Customer created successfully',
          schema: { $ref: '#/components/schemas/Customer' },
          example: {
            success: true,
            data: {
              id: '123e4567-e89b-12d3-a456-426614174000',
              customerNumber: 'CUST-001',
              companyName: 'Acme Corporation',
              contactName: 'John Doe',
              email: 'john.doe@acme.com',
              createdAt: '2024-07-30T10:30:00Z'
            }
          }
        },
        {
          statusCode: 400,
          description: 'Invalid request data',
          schema: { $ref: '#/components/schemas/Error' },
          example: {
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Invalid customer data',
              details: 'Email field is required'
            }
          }
        }
      ],
      examples: [
        {
          language: 'javascript',
          title: 'Create Customer with SDK',
          code: sdkExamples.javascript.customerManagement.split('// Create a new customer')[1].split('console.log')[0].trim()
        },
        {
          language: 'curl',
          title: 'Create Customer with cURL',
          code: sdkExamples.curl.customerManagement.split('# Create a customer')[1].split('# Get customer')[0].trim()
        }
      ]
    });

    // Invoice endpoints
    this.addEndpoint({
      method: 'POST',
      path: '/invoices',
      summary: 'Create a new invoice',
      description: 'Creates a new invoice with line items and automatically calculates totals and taxes.',
      tags: ['Invoices'],
      requestBody: {
        contentType: 'application/json',
        description: 'Invoice information',
        schema: {
          $ref: '#/components/schemas/CreateInvoiceRequest'
        },
        example: {
          customerId: '123e4567-e89b-12d3-a456-426614174000',
          issueDate: '2024-07-30',
          dueDate: '2024-08-29',
          paymentTerms: 'Net 30',
          currency: 'USD',
          notes: 'Thank you for your business!',
          lineItems: [
            {
              description: 'Professional Services',
              quantity: 10,
              unitPrice: 100.00,
              taxRate: 0.08
            }
          ]
        }
      },
      responses: [
        {
          statusCode: 201,
          description: 'Invoice created successfully',
          schema: { $ref: '#/components/schemas/Invoice' },
          example: {
            success: true,
            data: {
              id: '123e4567-e89b-12d3-a456-426614174002',
              invoiceNumber: 'INV-2024-001',
              status: 'DRAFT',
              subtotal: 1000.00,
              taxAmount: 80.00,
              total: 1080.00,
              createdAt: '2024-07-30T10:30:00Z'
            }
          }
        }
      ],
      examples: [
        {
          language: 'javascript',
          title: 'Create Invoice with SDK',
          code: sdkExamples.javascript.invoiceManagement.split('// Create an invoice')[1].split('console.log')[0].trim()
        }
      ]
    });

    // Payment endpoints
    this.addEndpoint({
      method: 'POST',
      path: '/payments',
      summary: 'Process a payment',
      description: 'Processes a payment for an invoice using the specified payment method.',
      tags: ['Payments'],
      requestBody: {
        contentType: 'application/json',
        description: 'Payment information',
        schema: {
          $ref: '#/components/schemas/ProcessPaymentRequest'
        },
        example: {
          invoiceId: '123e4567-e89b-12d3-a456-426614174002',
          amount: 1080.00,
          currency: 'USD',
          paymentMethod: {
            type: 'CREDIT_CARD',
            token: 'tok_1234567890'
          },
          description: 'Payment for Invoice INV-2024-001'
        }
      },
      responses: [
        {
          statusCode: 201,
          description: 'Payment processed successfully',
          schema: { $ref: '#/components/schemas/Payment' },
          example: {
            success: true,
            data: {
              id: '123e4567-e89b-12d3-a456-426614174005',
              status: 'COMPLETED',
              amount: 1080.00,
              processedAt: '2024-07-30T10:30:00Z'
            }
          }
        }
      ],
      examples: [
        {
          language: 'javascript',
          title: 'Process Payment with SDK',
          code: sdkExamples.javascript.paymentProcessing.split('// Process a payment')[1].split('console.log')[0].trim()
        }
      ]
    });

    // Analytics endpoints
    this.addEndpoint({
      method: 'GET',
      path: '/analytics/dashboard',
      summary: 'Get dashboard analytics',
      description: 'Retrieves comprehensive dashboard analytics including invoice status, sales metrics, and cash flow forecast.',
      tags: ['Analytics'],
      parameters: [
        {
          name: 'startDate',
          in: 'query',
          required: false,
          type: 'string',
          description: 'Start date for analytics period (YYYY-MM-DD)',
          example: '2024-01-01'
        },
        {
          name: 'endDate',
          in: 'query',
          required: false,
          type: 'string',
          description: 'End date for analytics period (YYYY-MM-DD)',
          example: '2024-12-31'
        },
        {
          name: 'currency',
          in: 'query',
          required: false,
          type: 'string',
          description: 'Filter by currency code',
          example: 'USD'
        }
      ],
      responses: [
        {
          statusCode: 200,
          description: 'Dashboard analytics retrieved successfully',
          example: {
            success: true,
            data: {
              statusSummary: {
                draft: 5,
                sent: 15,
                paid: 25,
                overdue: 7,
                total: 65
              },
              salesMetrics: {
                totalRevenue: 125000.00,
                averageInvoiceValue: 1923.08,
                paymentRate: 43.08
              },
              topCustomers: [
                {
                  customerId: '123e4567-e89b-12d3-a456-426614174000',
                  customerName: 'Acme Corporation',
                  totalRevenue: 25000.00
                }
              ]
            }
          }
        }
      ],
      examples: [
        {
          language: 'javascript',
          title: 'Get Dashboard Analytics',
          code: sdkExamples.javascript.analytics.split('// Get dashboard analytics')[1].split('console.log')[0].trim()
        }
      ]
    });
  }

  private addEndpoint(endpoint: ApiEndpoint): void {
    const key = `${endpoint.method}:${endpoint.path}`;
    this.endpoints.set(key, endpoint);
  }

  getEndpoint(method: string, path: string): ApiEndpoint | undefined {
    return this.endpoints.get(`${method}:${path}`);
  }

  getAllEndpoints(): ApiEndpoint[] {
    return Array.from(this.endpoints.values());
  }

  getEndpointsByTag(tag: string): ApiEndpoint[] {
    return this.getAllEndpoints().filter(endpoint => 
      endpoint.tags.includes(tag)
    );
  }

  generateMarkdownDocumentation(): string {
    const endpoints = this.getAllEndpoints();
    const groupedEndpoints = this.groupEndpointsByTag(endpoints);

    let markdown = `# Aria Finance Invoicing & Billing System API Documentation

## Overview

The Aria Finance Invoicing & Billing System provides a comprehensive REST API for managing invoices, customers, payments, and financial reporting. This API integrates seamlessly with the Aria Finance Core Accounting Engine.

## Base URL

\`\`\`
Production: https://api.ariafinance.com/v1
Development: http://localhost:3000/api/v1
\`\`\`

## Authentication

All API requests require authentication using Bearer tokens:

\`\`\`
Authorization: Bearer <your-token>
\`\`\`

## Rate Limiting

- 1000 requests per hour for authenticated users
- 100 requests per hour for unauthenticated requests

## Error Handling

The API uses standard HTTP status codes and returns detailed error information:

\`\`\`json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": "Email field is required",
    "timestamp": "2024-07-30T10:30:00Z",
    "requestId": "req_1234567890"
  }
}
\`\`\`

## SDK Examples

### JavaScript/TypeScript

\`\`\`bash
npm install @aria-finance/invoicing-sdk
\`\`\`

\`\`\`javascript
${sdkExamples.javascript.initialization}
\`\`\`

### Python

\`\`\`bash
pip install aria-finance-sdk
\`\`\`

\`\`\`python
${sdkExamples.python.initialization}
\`\`\`

### PHP

\`\`\`bash
composer require aria-finance/invoicing-sdk
\`\`\`

\`\`\`php
${sdkExamples.php.initialization}
\`\`\`

## API Endpoints

`;

    for (const [tag, tagEndpoints] of Object.entries(groupedEndpoints)) {
      markdown += `### ${tag}\n\n`;
      
      for (const endpoint of tagEndpoints) {
        markdown += this.generateEndpointMarkdown(endpoint);
      }
    }

    return markdown;
  }

  private groupEndpointsByTag(endpoints: ApiEndpoint[]): Record<string, ApiEndpoint[]> {
    const grouped: Record<string, ApiEndpoint[]> = {};
    
    for (const endpoint of endpoints) {
      for (const tag of endpoint.tags) {
        if (!grouped[tag]) {
          grouped[tag] = [];
        }
        grouped[tag].push(endpoint);
      }
    }
    
    return grouped;
  }

  private generateEndpointMarkdown(endpoint: ApiEndpoint): string {
    let markdown = `#### ${endpoint.method.toUpperCase()} ${endpoint.path}

${endpoint.description}

`;

    // Parameters
    if (endpoint.parameters && endpoint.parameters.length > 0) {
      markdown += `**Parameters:**

| Name | Type | Required | Description |
|------|------|----------|-------------|
`;
      for (const param of endpoint.parameters) {
        markdown += `| ${param.name} | ${param.type} | ${param.required ? 'Yes' : 'No'} | ${param.description} |\n`;
      }
      markdown += '\n';
    }

    // Request Body
    if (endpoint.requestBody) {
      markdown += `**Request Body:**

\`\`\`json
${JSON.stringify(endpoint.requestBody.example, null, 2)}
\`\`\`

`;
    }

    // Responses
    markdown += `**Responses:**

`;
    for (const response of endpoint.responses) {
      markdown += `**${response.statusCode}** - ${response.description}

\`\`\`json
${JSON.stringify(response.example, null, 2)}
\`\`\`

`;
    }

    // Examples
    if (endpoint.examples && endpoint.examples.length > 0) {
      markdown += `**Examples:**

`;
      for (const example of endpoint.examples) {
        markdown += `**${example.title}**

\`\`\`${example.language}
${example.code}
\`\`\`

`;
      }
    }

    markdown += '---\n\n';
    return markdown;
  }

  generatePostmanCollection(): any {
    return {
      ...postmanCollection,
      item: [
        ...postmanCollection.item,
        ...this.generatePostmanItems()
      ]
    };
  }

  private generatePostmanItems(): any[] {
    const endpoints = this.getAllEndpoints();
    const groupedEndpoints = this.groupEndpointsByTag(endpoints);
    const items = [];

    for (const [tag, tagEndpoints] of Object.entries(groupedEndpoints)) {
      const tagItem = {
        name: tag,
        item: tagEndpoints.map(endpoint => ({
          name: endpoint.summary,
          request: {
            method: endpoint.method.toUpperCase(),
            header: [
              {
                key: 'Content-Type',
                value: 'application/json'
              }
            ],
            body: endpoint.requestBody ? {
              mode: 'raw',
              raw: JSON.stringify(endpoint.requestBody.example, null, 2)
            } : undefined,
            url: {
              raw: `{{base_url}}${endpoint.path}`,
              host: ['{{base_url}}'],
              path: endpoint.path.split('/').filter(p => p)
            }
          },
          response: endpoint.responses.map(response => ({
            name: `${response.statusCode} - ${response.description}`,
            originalRequest: {
              method: endpoint.method.toUpperCase(),
              url: {
                raw: `{{base_url}}${endpoint.path}`,
                host: ['{{base_url}}'],
                path: endpoint.path.split('/').filter(p => p)
              }
            },
            status: response.description,
            code: response.statusCode,
            body: JSON.stringify(response.example, null, 2)
          }))
        }))
      };
      
      items.push(tagItem);
    }

    return items;
  }

  setupDocumentationRoutes(app: Express): void {
    // Serve markdown documentation
    app.get('/api/docs/markdown', (req: Request, res: Response) => {
      const markdown = this.generateMarkdownDocumentation();
      res.setHeader('Content-Type', 'text/markdown');
      res.send(markdown);
    });

    // Serve Postman collection
    app.get('/api/postman.json', (req: Request, res: Response) => {
      const collection = this.generatePostmanCollection();
      res.setHeader('Content-Type', 'application/json');
      res.json(collection);
    });

    // Serve SDK examples
    app.get('/api/sdk-examples', (req: Request, res: Response) => {
      res.json({
        success: true,
        data: {
          languages: Object.keys(sdkExamples),
          examples: sdkExamples
        }
      });
    });

    // Serve specific SDK examples
    app.get('/api/sdk-examples/:language', (req: Request, res: Response) => {
      const { language } = req.params;
      const examples = sdkExamples[language as keyof typeof sdkExamples];
      
      if (!examples) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'LANGUAGE_NOT_FOUND',
            message: `SDK examples not available for language: ${language}`,
            availableLanguages: Object.keys(sdkExamples)
          }
        });
      }

      res.json({
        success: true,
        data: {
          language,
          examples
        }
      });
    });

    // API endpoint documentation
    app.get('/api/endpoints', (req: Request, res: Response) => {
      const endpoints = this.getAllEndpoints();
      res.json({
        success: true,
        data: {
          total: endpoints.length,
          endpoints: endpoints.map(endpoint => ({
            method: endpoint.method,
            path: endpoint.path,
            summary: endpoint.summary,
            tags: endpoint.tags
          }))
        }
      });
    });

    // Get specific endpoint documentation
    app.get('/api/endpoints/:method/:path(*)', (req: Request, res: Response) => {
      const { method } = req.params;
      const path = `/${req.params.path}`;
      const endpoint = this.getEndpoint(method.toUpperCase(), path);
      
      if (!endpoint) {
        return res.status(404).json({
          success: false,
          error: {
            code: 'ENDPOINT_NOT_FOUND',
            message: `Endpoint not found: ${method.toUpperCase()} ${path}`
          }
        });
      }

      res.json({
        success: true,
        data: endpoint
      });
    });
  }
}
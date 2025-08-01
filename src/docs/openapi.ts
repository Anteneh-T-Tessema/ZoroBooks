import { OpenAPIV3 } from 'openapi-types';

export const openApiSpec: OpenAPIV3.Document = {
  openapi: '3.0.0',
  info: {
    title: 'Aria Finance Core Accounting Engine API',
    version: '1.0.0',
    description: `
      A comprehensive double-entry bookkeeping system with bank integration, 
      AI-powered transaction categorization, and financial reporting capabilities.
      
      ## Features
      - **Double-Entry Bookkeeping**: Maintains accounting integrity with automatic validation
      - **Bank Integration**: Secure connection to bank accounts via Plaid API
      - **AI Categorization**: Intelligent transaction categorization with learning capabilities
      - **Financial Reporting**: Real-time generation of Income Statement, Balance Sheet, and Cash Flow Statement
      - **Multi-Tenant**: Organization-level data isolation and security
      - **Audit Trail**: Complete transaction history and audit logging
      
      ## Authentication
      All API endpoints require JWT authentication. Include the token in the Authorization header:
      \`Authorization: Bearer <your-jwt-token>\`
      
      ## Rate Limiting
      API requests are rate-limited to prevent abuse. Current limits:
      - 100 requests per minute per user
      - 1000 requests per hour per organization
      
      ## Error Handling
      The API uses standard HTTP status codes and returns detailed error information:
      - 400: Bad Request - Invalid input data
      - 401: Unauthorized - Authentication required
      - 403: Forbidden - Insufficient permissions
      - 404: Not Found - Resource not found
      - 422: Unprocessable Entity - Business logic error
      - 429: Too Many Requests - Rate limit exceeded
      - 500: Internal Server Error - Server error
    `,
    contact: {
      name: 'Aria Finance Team',
      email: 'support@aria-finance.com',
      url: 'https://aria-finance.com/support'
    },
    license: {
      name: 'MIT',
      url: 'https://opensource.org/licenses/MIT'
    },
    termsOfService: 'https://aria-finance.com/terms'
  },
  servers: [
    {
      url: 'http://localhost:3000/api/v1',
      description: 'Development server'
    },
    {
      url: 'https://api-staging.aria-finance.com/api/v1',
      description: 'Staging server'
    },
    {
      url: 'https://api.aria-finance.com/api/v1',
      description: 'Production server'
    }
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT token obtained from the /auth/login endpoint'
      }
    },
    parameters: {
      OrganizationId: {
        name: 'organizationId',
        in: 'path',
        required: true,
        schema: {
          type: 'string',
          format: 'uuid'
        },
        description: 'Organization identifier',
        example: '123e4567-e89b-12d3-a456-426614174000'
      },
      AccountId: {
        name: 'accountId',
        in: 'path',
        required: true,
        schema: {
          type: 'string',
          format: 'uuid'
        },
        description: 'Account identifier',
        example: '123e4567-e89b-12d3-a456-426614174000'
      },
      JournalEntryId: {
        name: 'entryId',
        in: 'path',
        required: true,
        schema: {
          type: 'string',
          format: 'uuid'
        },
        description: 'Journal entry identifier',
        example: '123e4567-e89b-12d3-a456-426614174000'
      },
      BankConnectionId: {
        name: 'connectionId',
        in: 'path',
        required: true,
        schema: {
          type: 'string',
          format: 'uuid'
        },
        description: 'Bank connection identifier',
        example: '123e4567-e89b-12d3-a456-426614174000'
      },
      SuggestionId: {
        name: 'suggestionId',
        in: 'path',
        required: true,
        schema: {
          type: 'string',
          format: 'uuid'
        },
        description: 'AI suggestion identifier',
        example: '123e4567-e89b-12d3-a456-426614174000'
      },
      Page: {
        name: 'page',
        in: 'query',
        schema: {
          type: 'integer',
          minimum: 1,
          default: 1
        },
        description: 'Page number for pagination'
      },
      Limit: {
        name: 'limit',
        in: 'query',
        schema: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 20
        },
        description: 'Number of items per page'
      },
      StartDate: {
        name: 'startDate',
        in: 'query',
        schema: {
          type: 'string',
          format: 'date'
        },
        description: 'Start date for filtering (YYYY-MM-DD)',
        example: '2024-01-01'
      },
      EndDate: {
        name: 'endDate',
        in: 'query',
        schema: {
          type: 'string',
          format: 'date'
        },
        description: 'End date for filtering (YYYY-MM-DD)',
        example: '2024-01-31'
      },
      AsOfDate: {
        name: 'asOfDate',
        in: 'query',
        schema: {
          type: 'string',
          format: 'date'
        },
        description: 'As-of date for balance sheet reports (YYYY-MM-DD)',
        example: '2024-01-31'
      }
    },
    responses: {
      BadRequest: {
        description: 'Bad request - invalid input data',
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/Error'
            },
            examples: {
              validationError: {
                summary: 'Validation error',
                value: {
                  error: {
                    code: 'VALIDATION_ERROR',
                    message: 'Invalid input data provided',
                    details: {
                      field: 'email',
                      reason: 'Invalid email format'
                    },
                    timestamp: '2024-01-15T10:30:00Z',
                    requestId: 'req_123e4567-e89b-12d3-a456-426614174000',
                    path: '/api/v1/auth/login',
                    method: 'POST'
                  }
                }
              }
            }
          }
        }
      },
      Unauthorized: {
        description: 'Unauthorized - authentication required',
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/Error'
            },
            examples: {
              missingToken: {
                summary: 'Missing authentication token',
                value: {
                  error: {
                    code: 'UNAUTHORIZED',
                    message: 'Authentication token required',
                    timestamp: '2024-01-15T10:30:00Z',
                    requestId: 'req_123e4567-e89b-12d3-a456-426614174000'
                  }
                }
              },
              invalidToken: {
                summary: 'Invalid authentication token',
                value: {
                  error: {
                    code: 'INVALID_TOKEN',
                    message: 'Invalid or expired authentication token',
                    timestamp: '2024-01-15T10:30:00Z',
                    requestId: 'req_123e4567-e89b-12d3-a456-426614174000'
                  }
                }
              }
            }
          }
        }
      },
      Forbidden: {
        description: 'Forbidden - insufficient permissions',
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/Error'
            },
            examples: {
              insufficientPermissions: {
                summary: 'Insufficient permissions',
                value: {
                  error: {
                    code: 'FORBIDDEN',
                    message: 'Insufficient permissions to access this resource',
                    details: {
                      requiredRole: 'admin',
                      userRole: 'user'
                    },
                    timestamp: '2024-01-15T10:30:00Z',
                    requestId: 'req_123e4567-e89b-12d3-a456-426614174000'
                  }
                }
              }
            }
          }
        }
      },
      NotFound: {
        description: 'Resource not found',
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/Error'
            },
            examples: {
              resourceNotFound: {
                summary: 'Resource not found',
                value: {
                  error: {
                    code: 'NOT_FOUND',
                    message: 'The requested resource was not found',
                    details: {
                      resource: 'account',
                      id: '123e4567-e89b-12d3-a456-426614174000'
                    },
                    timestamp: '2024-01-15T10:30:00Z',
                    requestId: 'req_123e4567-e89b-12d3-a456-426614174000'
                  }
                }
              }
            }
          }
        }
      },
      UnprocessableEntity: {
        description: 'Unprocessable entity - business logic error',
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/Error'
            },
            examples: {
              businessLogicError: {
                summary: 'Business logic error',
                value: {
                  error: {
                    code: 'BUSINESS_LOGIC_ERROR',
                    message: 'Journal entry does not balance',
                    details: {
                      totalDebits: 1000.00,
                      totalCredits: 900.00,
                      difference: 100.00
                    },
                    timestamp: '2024-01-15T10:30:00Z',
                    requestId: 'req_123e4567-e89b-12d3-a456-426614174000'
                  }
                }
              }
            }
          }
        }
      },
      TooManyRequests: {
        description: 'Too many requests - rate limit exceeded',
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/Error'
            },
            examples: {
              rateLimitExceeded: {
                summary: 'Rate limit exceeded',
                value: {
                  error: {
                    code: 'RATE_LIMIT_EXCEEDED',
                    message: 'Too many requests. Please try again later.',
                    details: {
                      limit: 100,
                      windowMs: 60000,
                      retryAfter: 30
                    },
                    timestamp: '2024-01-15T10:30:00Z',
                    requestId: 'req_123e4567-e89b-12d3-a456-426614174000'
                  }
                }
              }
            }
          }
        }
      },
      InternalServerError: {
        description: 'Internal server error',
        content: {
          'application/json': {
            schema: {
              $ref: '#/components/schemas/Error'
            },
            examples: {
              serverError: {
                summary: 'Internal server error',
                value: {
                  error: {
                    code: 'INTERNAL_SERVER_ERROR',
                    message: 'An unexpected error occurred. Please try again later.',
                    timestamp: '2024-01-15T10:30:00Z',
                    requestId: 'req_123e4567-e89b-12d3-a456-426614174000'
                  }
                }
              }
            }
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
      description: 'User authentication and authorization endpoints'
    },
    {
      name: 'Accounts',
      description: 'Chart of Accounts management endpoints'
    },
    {
      name: 'Journal',
      description: 'Journal entries and double-entry bookkeeping endpoints'
    },
    {
      name: 'Bank',
      description: 'Bank integration and transaction import endpoints'
    },
    {
      name: 'AI',
      description: 'AI-powered transaction categorization endpoints'
    },
    {
      name: 'Reports',
      description: 'Financial reporting and statement generation endpoints'
    },
    {
      name: 'System',
      description: 'System health, monitoring, and administrative endpoints'
    }
  ],
  paths: {}
};
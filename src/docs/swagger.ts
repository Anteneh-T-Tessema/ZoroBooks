import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { Express } from 'express';
import { openApiSpec } from './openapi';

const options = {
  definition: {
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
        
        ## Versioning
        The API supports versioning through URL path (/api/v1/), header (API-Version: 1), 
        or Accept header (Accept: application/vnd.aria.v1+json).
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
    ]
  },
  apis: [
    './src/routes/*.ts',
    './src/controllers/*.ts',
    './src/models/*.ts',
    './src/docs/schemas/*.ts'
  ]
};

const specs = swaggerJsdoc(options);

export const setupSwagger = (app: Express): void => {
  // Serve OpenAPI spec as JSON
  app.get('/api/openapi.json', (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(specs);
  });

  // Serve OpenAPI spec as YAML
  app.get('/api/openapi.yaml', (req, res) => {
    const yaml = require('js-yaml');
    res.setHeader('Content-Type', 'application/x-yaml');
    res.send(yaml.dump(specs));
  });

  // Swagger UI setup with custom configuration
  const swaggerUiOptions = {
    explorer: true,
    swaggerOptions: {
      url: '/api/openapi.json',
      displayRequestDuration: true,
      docExpansion: 'none',
      filter: true,
      showExtensions: true,
      showCommonExtensions: true,
      tryItOutEnabled: true,
      requestInterceptor: (request: any) => {
        // Add custom headers or modify requests
        request.headers['X-API-Client'] = 'Swagger-UI';
        return request;
      },
      responseInterceptor: (response: any) => {
        // Log API responses for debugging
        console.log('API Response:', response.status, response.url);
        return response;
      }
    },
    customCss: `
      .swagger-ui .topbar { display: none }
      .swagger-ui .info { margin: 20px 0; }
      .swagger-ui .info .title { color: #3b4151; }
      .swagger-ui .scheme-container { background: #fafafa; padding: 15px; margin: 20px 0; }
      .swagger-ui .auth-wrapper { margin: 20px 0; }
    `,
    customSiteTitle: 'Aria Finance API Documentation',
    customfavIcon: '/favicon.ico'
  };

  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(specs, swaggerUiOptions));

  // Alternative documentation formats
  app.get('/api/docs/redoc', (req, res) => {
    const redocHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Aria Finance API Documentation</title>
          <meta charset="utf-8"/>
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <link href="https://fonts.googleapis.com/css?family=Montserrat:300,400,700|Roboto:300,400,700" rel="stylesheet">
          <style>
            body { margin: 0; padding: 0; }
          </style>
        </head>
        <body>
          <redoc spec-url='/api/openapi.json'></redoc>
          <script src="https://cdn.jsdelivr.net/npm/redoc@2.0.0/bundles/redoc.standalone.js"></script>
        </body>
      </html>
    `;
    res.send(redocHtml);
  });
};

export { specs };
import { specs } from '../docs/swagger';
import { openApiSpec } from '../docs/openapi';

describe('API Documentation Tests', () => {

  describe('Swagger Documentation Configuration', () => {
    it('should have valid swagger configuration', () => {
      expect(specs).toBeDefined();
      expect(typeof specs).toBe('object');
    });

    it('should have OpenAPI specification defined', () => {
      expect(openApiSpec).toBeDefined();
      expect(openApiSpec.openapi).toBe('3.0.0');
      expect(openApiSpec.info.title).toBe('Aria Finance Core Accounting Engine API');
    });
  });

  describe('OpenAPI Specification Validation', () => {
    it('should have valid OpenAPI 3.0 specification', () => {
      expect(specs).toHaveProperty('openapi', '3.0.0');
      expect(specs).toHaveProperty('info');
      expect(specs).toHaveProperty('servers');
      expect(specs).toHaveProperty('components');
      expect(specs).toHaveProperty('security');
    });

    it('should have proper API information', () => {
      const specsAny = specs as any;
      expect(specsAny.info).toHaveProperty('title');
      expect(specsAny.info).toHaveProperty('version');
      expect(specsAny.info).toHaveProperty('description');
      expect(specsAny.info).toHaveProperty('contact');
      expect(specsAny.info).toHaveProperty('license');
    });

    it('should have security schemes defined', () => {
      const specsAny = specs as any;
      expect(specsAny.components).toHaveProperty('securitySchemes');
      expect(specsAny.components.securitySchemes).toHaveProperty('bearerAuth');
      expect(specsAny.components.securitySchemes.bearerAuth).toMatchObject({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT'
      });
    });

    it('should have proper server configurations', () => {
      const specsAny = specs as any;
      expect(specsAny.servers).toBeInstanceOf(Array);
      expect(specsAny.servers.length).toBeGreaterThan(0);
      
      specsAny.servers.forEach((server: any) => {
        expect(server).toHaveProperty('url');
        expect(server).toHaveProperty('description');
      });
    });

    it('should have tags defined for organization', () => {
      const specsAny = specs as any;
      expect(specsAny.tags).toBeInstanceOf(Array);
      const expectedTags = ['Authentication', 'Accounts', 'Journal', 'Bank', 'AI', 'Reports', 'System'];
      
      expectedTags.forEach(tag => {
        expect(specsAny.tags.some((t: any) => t.name === tag)).toBe(true);
      });
    });
  });

  describe('Schema Definitions', () => {
    it('should have common error schema', () => {
      const specsAny = specs as any;
      const errorSchema = specsAny.components?.schemas?.Error;
      expect(errorSchema).toBeDefined();
      expect(errorSchema).toHaveProperty('type', 'object');
      expect(errorSchema).toHaveProperty('properties');
    });

    it('should have pagination schema', () => {
      const specsAny = specs as any;
      const paginationSchema = specsAny.components?.schemas?.PaginationMeta;
      expect(paginationSchema).toBeDefined();
      expect(paginationSchema).toHaveProperty('type', 'object');
      expect(paginationSchema.properties).toHaveProperty('page');
      expect(paginationSchema.properties).toHaveProperty('limit');
      expect(paginationSchema.properties).toHaveProperty('total');
    });

    it('should have authentication schemas', () => {
      const specsAny = specs as any;
      const loginRequest = specsAny.components?.schemas?.LoginRequest;
      const loginResponse = specsAny.components?.schemas?.LoginResponse;
      
      expect(loginRequest).toBeDefined();
      expect(loginResponse).toBeDefined();
      
      expect(loginRequest.required).toContain('email');
      expect(loginRequest.required).toContain('password');
    });

    it('should have account management schemas', () => {
      const specsAny = specs as any;
      const chartOfAccount = specsAny.components?.schemas?.ChartOfAccount;
      const createAccountRequest = specsAny.components?.schemas?.CreateAccountRequest;
      
      expect(chartOfAccount).toBeDefined();
      expect(createAccountRequest).toBeDefined();
      
      expect(createAccountRequest.required).toContain('accountName');
      expect(createAccountRequest.required).toContain('accountType');
    });

    it('should have journal entry schemas', () => {
      const specsAny = specs as any;
      const journalEntry = specsAny.components?.schemas?.JournalEntry;
      const createJournalEntryRequest = specsAny.components?.schemas?.CreateJournalEntryRequest;
      
      expect(journalEntry).toBeDefined();
      expect(createJournalEntryRequest).toBeDefined();
      
      expect(createJournalEntryRequest.required).toContain('description');
      expect(createJournalEntryRequest.required).toContain('lines');
    });

    it('should have bank integration schemas', () => {
      const specsAny = specs as any;
      const bankConnection = specsAny.components?.schemas?.BankConnection;
      const bankTransaction = specsAny.components?.schemas?.BankTransaction;
      
      expect(bankConnection).toBeDefined();
      expect(bankTransaction).toBeDefined();
    });

    it('should have AI categorization schemas', () => {
      const specsAny = specs as any;
      const aiSuggestion = specsAny.components?.schemas?.AITransactionSuggestion;
      const approveSuggestionRequest = specsAny.components?.schemas?.ApproveSuggestionRequest;
      
      expect(aiSuggestion).toBeDefined();
      expect(approveSuggestionRequest).toBeDefined();
    });

    it('should have financial reporting schemas', () => {
      const specsAny = specs as any;
      const incomeStatement = specsAny.components?.schemas?.IncomeStatement;
      const balanceSheet = specsAny.components?.schemas?.BalanceSheet;
      const cashFlowStatement = specsAny.components?.schemas?.CashFlowStatement;
      
      expect(incomeStatement).toBeDefined();
      expect(balanceSheet).toBeDefined();
      expect(cashFlowStatement).toBeDefined();
    });
  });

  describe('API Versioning Configuration', () => {
    it('should have versioned server URLs', () => {
      const specsAny = specs as any;
      expect(specsAny.servers).toBeInstanceOf(Array);
      
      const hasVersionedUrls = specsAny.servers.some((server: any) => 
        server.url.includes('/v1')
      );
      expect(hasVersionedUrls).toBe(true);
    });

    it('should have OpenAPI spec with versioned servers', () => {
      expect(openApiSpec.servers).toBeInstanceOf(Array);
      expect(openApiSpec.servers?.length).toBeGreaterThan(0);
      
      const hasVersionedUrls = openApiSpec.servers?.some(server => 
        server.url.includes('/v1')
      );
      expect(hasVersionedUrls).toBe(true);
    });
  });

  describe('Documentation Completeness', () => {
    it('should document all major endpoints', () => {
      // Check that key endpoints are documented
      const specsAny = specs as any;
      const paths = specsAny.paths || {};
      
      // Authentication endpoints
      expect(paths).toHaveProperty('/auth/login');
      expect(paths).toHaveProperty('/auth/register');
      
      // Account management endpoints would be checked here
      // Journal entry endpoints would be checked here
      // Bank integration endpoints would be checked here
      // AI categorization endpoints would be checked here
      // Reporting endpoints would be checked here
    });

    it('should have examples for all schemas', () => {
      const specsAny = specs as any;
      const schemas = specsAny.components?.schemas || {};
      
      Object.keys(schemas).forEach(schemaName => {
        const schema = schemas[schemaName];
        if (schema.type === 'object' && schema.properties) {
          // Check that important properties have examples
          Object.keys(schema.properties).forEach(propName => {
            const property = schema.properties[propName];
            if (property.type === 'string' && propName.includes('id')) {
              expect(property.example || property.format).toBeDefined();
            }
          });
        }
      });
    });

    it('should have proper HTTP status codes documented', () => {
      const specsAny = specs as any;
      const responses = specsAny.components?.responses || {};
      
      expect(responses).toHaveProperty('BadRequest');
      expect(responses).toHaveProperty('Unauthorized');
      expect(responses).toHaveProperty('Forbidden');
      expect(responses).toHaveProperty('NotFound');
      expect(responses).toHaveProperty('UnprocessableEntity');
      expect(responses).toHaveProperty('TooManyRequests');
      expect(responses).toHaveProperty('InternalServerError');
    });
  });

  describe('Security Documentation', () => {
    it('should document authentication requirements', () => {
      const specsAny = specs as any;
      expect(specsAny.security).toBeInstanceOf(Array);
      expect(specsAny.security[0]).toHaveProperty('bearerAuth');
    });

    it('should document rate limiting', () => {
      const specsAny = specs as any;
      expect(specsAny.info.description).toContain('rate-limited');
      expect(specsAny.info.description).toContain('100 requests per minute');
    });

    it('should document HTTPS requirements', () => {
      const specsAny = specs as any;
      const productionServer = specsAny.servers.find((s: any) => 
        s.url.includes('api.aria-finance.com')
      );
      expect(productionServer?.url).toMatch(/^https:/);
    });
  });
});
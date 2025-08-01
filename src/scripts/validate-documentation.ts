#!/usr/bin/env ts-node

/**
 * Documentation Validation Script
 * 
 * This script validates the API documentation to ensure:
 * - OpenAPI specification is valid
 * - All schemas are properly defined
 * - Examples are provided
 * - Required fields are documented
 * - Endpoints are properly documented
 */

import { specs } from '../docs/swagger';
import { openApiSpec } from '../docs/openapi';
import * as fs from 'fs';
import * as path from 'path';

interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

class DocumentationValidator {
  private errors: string[] = [];
  private warnings: string[] = [];

  validate(): ValidationResult {
    console.log('🔍 Validating API Documentation...\n');

    this.validateOpenAPISpec();
    this.validateSchemas();
    this.validateEndpoints();
    this.validateExamples();
    this.validateSecurity();
    this.validateVersioning();
    this.validateFiles();

    const result: ValidationResult = {
      valid: this.errors.length === 0,
      errors: this.errors,
      warnings: this.warnings
    };

    this.printResults(result);
    return result;
  }

  private validateOpenAPISpec(): void {
    console.log('📋 Validating OpenAPI Specification...');

    const specsAny = specs as any;

    // Check basic structure
    if (!specsAny.openapi) {
      this.errors.push('Missing openapi version');
    } else if (specsAny.openapi !== '3.0.0') {
      this.warnings.push(`OpenAPI version ${specsAny.openapi} - consider using 3.0.0`);
    }

    // Check info section
    const info = specsAny.info;
    if (!info) {
      this.errors.push('Missing info section');
    } else {
      if (!info.title) this.errors.push('Missing API title');
      if (!info.version) this.errors.push('Missing API version');
      if (!info.description) this.warnings.push('Missing API description');
      if (!info.contact) this.warnings.push('Missing contact information');
      if (!info.license) this.warnings.push('Missing license information');
    }

    // Check servers
    const servers = specsAny.servers;
    if (!servers || !Array.isArray(servers) || servers.length === 0) {
      this.errors.push('Missing or empty servers array');
    } else {
      servers.forEach((server: any, index: number) => {
        if (!server.url) this.errors.push(`Server ${index} missing URL`);
        if (!server.description) this.warnings.push(`Server ${index} missing description`);
      });
    }

    console.log('✅ OpenAPI specification validation complete\n');
  }

  private validateSchemas(): void {
    console.log('📊 Validating Schema Definitions...');

    const specsAny = specs as any;
    const components = specsAny.components;
    if (!components) {
      this.errors.push('Missing components section');
      return;
    }

    const schemas = components.schemas;
    if (!schemas) {
      this.errors.push('Missing schemas in components');
      return;
    }

    // Required schemas
    const requiredSchemas = [
      'Error',
      'PaginationMeta',
      'LoginRequest',
      'LoginResponse',
      'ChartOfAccount',
      'JournalEntry',
      'BankConnection',
      'AITransactionSuggestion'
    ];

    requiredSchemas.forEach(schemaName => {
      if (!schemas[schemaName]) {
        this.errors.push(`Missing required schema: ${schemaName}`);
      } else {
        this.validateSchema(schemaName, schemas[schemaName]);
      }
    });

    console.log('✅ Schema validation complete\n');
  }

  private validateSchema(name: string, schema: any): void {
    if (!schema.type && !schema.$ref) {
      this.warnings.push(`Schema ${name} missing type or $ref`);
    }

    if (schema.type === 'object' && !schema.properties) {
      this.warnings.push(`Object schema ${name} missing properties`);
    }

    // Check for examples in properties
    if (schema.properties) {
      Object.keys(schema.properties).forEach(propName => {
        const property = schema.properties[propName];
        if (property.type === 'string' && propName.includes('id') && !property.example && !property.format) {
          this.warnings.push(`Property ${name}.${propName} missing example or format`);
        }
      });
    }
  }

  private validateEndpoints(): void {
    console.log('🛣️  Validating API Endpoints...');

    const specsAny = specs as any;
    const paths = specsAny.paths;
    if (!paths) {
      this.errors.push('Missing paths section');
      return;
    }

    // Check for essential endpoints
    const essentialEndpoints = [
      '/auth/login',
      '/auth/register'
    ];

    essentialEndpoints.forEach(endpoint => {
      if (!paths[endpoint]) {
        this.errors.push(`Missing essential endpoint: ${endpoint}`);
      }
    });

    // Validate endpoint structure
    Object.keys(paths).forEach(path => {
      const pathItem = paths[path];
      Object.keys(pathItem).forEach(method => {
        if (['get', 'post', 'put', 'delete', 'patch'].includes(method)) {
          this.validateEndpoint(path, method, pathItem[method]);
        }
      });
    });

    console.log('✅ Endpoint validation complete\n');
  }

  private validateEndpoint(path: string, method: string, operation: any): void {
    const operationId = `${method.toUpperCase()} ${path}`;

    if (!operation.summary) {
      this.warnings.push(`${operationId} missing summary`);
    }

    if (!operation.description) {
      this.warnings.push(`${operationId} missing description`);
    }

    if (!operation.tags || operation.tags.length === 0) {
      this.warnings.push(`${operationId} missing tags`);
    }

    if (!operation.responses) {
      this.errors.push(`${operationId} missing responses`);
    } else {
      if (!operation.responses['200'] && !operation.responses['201'] && !operation.responses['204']) {
        this.warnings.push(`${operationId} missing success response`);
      }
    }
  }

  private validateExamples(): void {
    console.log('📝 Validating Examples...');

    const specsAny = specs as any;
    const schemas = specsAny.components?.schemas;
    if (!schemas) return;

    let schemasWithExamples = 0;
    let totalSchemas = 0;

    Object.keys(schemas).forEach(schemaName => {
      totalSchemas++;
      const schema = schemas[schemaName];
      
      if (this.hasExamples(schema)) {
        schemasWithExamples++;
      } else {
        this.warnings.push(`Schema ${schemaName} missing examples`);
      }
    });

    const exampleCoverage = (schemasWithExamples / totalSchemas) * 100;
    if (exampleCoverage < 80) {
      this.warnings.push(`Low example coverage: ${exampleCoverage.toFixed(1)}% (target: 80%)`);
    }

    console.log(`📊 Example coverage: ${exampleCoverage.toFixed(1)}%\n`);
  }

  private hasExamples(schema: any): boolean {
    if (schema.example) return true;
    
    if (schema.properties) {
      return Object.values(schema.properties).some((prop: any) => 
        prop.example !== undefined
      );
    }

    return false;
  }

  private validateSecurity(): void {
    console.log('🔒 Validating Security Documentation...');

    const specsAny = specs as any;
    const components = specsAny.components;
    if (!components?.securitySchemes) {
      this.errors.push('Missing security schemes');
      return;
    }

    if (!components.securitySchemes.bearerAuth) {
      this.errors.push('Missing bearerAuth security scheme');
    }

    const security = specsAny.security;
    if (!security || !Array.isArray(security) || security.length === 0) {
      this.warnings.push('Missing global security requirements');
    }

    console.log('✅ Security validation complete\n');
  }

  private validateVersioning(): void {
    console.log('🔄 Validating API Versioning...');

    const specsAny = specs as any;
    const servers = specsAny.servers;
    if (servers) {
      const hasVersionedUrls = servers.some((server: any) => 
        server.url.includes('/v1')
      );
      
      if (!hasVersionedUrls) {
        this.warnings.push('No versioned URLs found in servers');
      }
    }

    // Check OpenAPI spec versioning
    if (openApiSpec.servers) {
      const hasVersionedUrls = openApiSpec.servers.some(server => 
        server.url.includes('/v1')
      );
      
      if (!hasVersionedUrls) {
        this.warnings.push('No versioned URLs found in OpenAPI spec');
      }
    }

    console.log('✅ Versioning validation complete\n');
  }

  private validateFiles(): void {
    console.log('📁 Validating Documentation Files...');

    const requiredFiles = [
      'src/docs/README.md',
      'src/docs/openapi.ts',
      'src/docs/swagger.ts',
      'src/docs/versioning-strategy.md',
      'src/docs/schemas/common.ts',
      'src/docs/schemas/auth.ts',
      'src/docs/schemas/accounts.ts',
      'src/docs/schemas/journal.ts',
      'src/docs/schemas/bank.ts',
      'src/docs/schemas/ai.ts',
      'src/docs/schemas/reports.ts'
    ];

    requiredFiles.forEach(filePath => {
      if (!fs.existsSync(filePath)) {
        this.errors.push(`Missing required file: ${filePath}`);
      } else {
        const stats = fs.statSync(filePath);
        if (stats.size === 0) {
          this.warnings.push(`Empty file: ${filePath}`);
        }
      }
    });

    console.log('✅ File validation complete\n');
  }

  private printResults(result: ValidationResult): void {
    console.log('📊 Validation Results');
    console.log('='.repeat(50));

    if (result.valid) {
      console.log('✅ Documentation validation PASSED');
    } else {
      console.log('❌ Documentation validation FAILED');
    }

    if (result.errors.length > 0) {
      console.log('\n🚨 Errors:');
      result.errors.forEach(error => console.log(`  - ${error}`));
    }

    if (result.warnings.length > 0) {
      console.log('\n⚠️  Warnings:');
      result.warnings.forEach(warning => console.log(`  - ${warning}`));
    }

    console.log(`\n📈 Summary:`);
    console.log(`  - Errors: ${result.errors.length}`);
    console.log(`  - Warnings: ${result.warnings.length}`);
    console.log(`  - Status: ${result.valid ? 'PASS' : 'FAIL'}`);
  }
}

// Run validation if called directly
if (require.main === module) {
  const validator = new DocumentationValidator();
  const result = validator.validate();
  
  process.exit(result.valid ? 0 : 1);
}

export { DocumentationValidator };
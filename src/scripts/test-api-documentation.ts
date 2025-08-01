import { MikroORM } from '@mikro-orm/core';
import express from 'express';
import { ApiDocumentationService } from '../services/ApiDocumentationService';
import { setupSwagger } from '../config/swagger';
import mikroOrmConfig from '../config/mikro-orm.config';
import fs from 'fs';
import path from 'path';

async function testApiDocumentation() {
  console.log('📚 Testing API Documentation Service...');

  try {
    // Initialize MikroORM
    const orm = await MikroORM.init(mikroOrmConfig);
    const em = orm.em.fork();

    // Create Express app for testing
    const app = express();
    app.use(express.json());

    // Initialize documentation service
    const docService = new ApiDocumentationService();

    // Setup documentation routes
    docService.setupDocumentationRoutes(app);

    // Setup Swagger
    setupSwagger(app);

    console.log('✅ API Documentation Service initialized');

    // Test endpoint retrieval
    console.log('🔍 Testing endpoint retrieval...');
    const customerEndpoint = docService.getEndpoint('POST', '/customers');
    if (customerEndpoint) {
      console.log('✅ Customer endpoint found:', customerEndpoint.summary);
    } else {
      console.log('❌ Customer endpoint not found');
    }

    // Test endpoints by tag
    console.log('🏷️ Testing endpoints by tag...');
    const customerEndpoints = docService.getEndpointsByTag('Customers');
    console.log(`✅ Found ${customerEndpoints.length} customer endpoints`);

    const analyticsEndpoints = docService.getEndpointsByTag('Analytics');
    console.log(`✅ Found ${analyticsEndpoints.length} analytics endpoints`);

    // Test all endpoints
    console.log('📋 Testing all endpoints...');
    const allEndpoints = docService.getAllEndpoints();
    console.log(`✅ Total endpoints: ${allEndpoints.length}`);

    // Group endpoints by tag
    const endpointsByTag: Record<string, number> = {};
    allEndpoints.forEach(endpoint => {
      endpoint.tags.forEach(tag => {
        endpointsByTag[tag] = (endpointsByTag[tag] || 0) + 1;
      });
    });

    console.log('📊 Endpoints by tag:');
    Object.entries(endpointsByTag).forEach(([tag, count]) => {
      console.log(`   - ${tag}: ${count} endpoints`);
    });

    // Test markdown generation
    console.log('📝 Testing markdown documentation generation...');
    try {
      const markdown = docService.generateMarkdownDocumentation();
      const markdownPath = path.join(__dirname, '../docs/generated/api-documentation.md');
      
      // Ensure directory exists
      const docsDir = path.dirname(markdownPath);
      if (!fs.existsSync(docsDir)) {
        fs.mkdirSync(docsDir, { recursive: true });
      }
      
      fs.writeFileSync(markdownPath, markdown);
      console.log(`✅ Markdown documentation generated: ${markdownPath}`);
      console.log(`   - Size: ${(markdown.length / 1024).toFixed(1)} KB`);
    } catch (error) {
      console.log('❌ Markdown generation error:', error);
    }

    // Test Postman collection generation
    console.log('📮 Testing Postman collection generation...');
    try {
      const postmanCollection = docService.generatePostmanCollection();
      const postmanPath = path.join(__dirname, '../docs/generated/postman-collection.json');
      
      fs.writeFileSync(postmanPath, JSON.stringify(postmanCollection, null, 2));
      console.log(`✅ Postman collection generated: ${postmanPath}`);
      console.log(`   - Collections: ${postmanCollection.item.length}`);
      
      // Count total requests
      let totalRequests = 0;
      postmanCollection.item.forEach((item: any) => {
        if (item.item) {
          totalRequests += item.item.length;
        }
      });
      console.log(`   - Total requests: ${totalRequests}`);
    } catch (error) {
      console.log('❌ Postman collection generation error:', error);
    }

    // Test documentation server
    console.log('🌐 Testing documentation server...');
    const server = app.listen(0, () => {
      const address = server.address();
      if (address && typeof address === 'object') {
        const port = address.port;
        console.log(`✅ Documentation server running on port ${port}`);
        
        // Test various endpoints
        testDocumentationEndpoints(port).then(() => {
          server.close();
          console.log('✅ Documentation server tests completed');
        }).catch((error) => {
          console.log('❌ Documentation server tests failed:', error);
          server.close();
        });
      }
    });

    await orm.close();
    console.log('✅ API documentation testing completed successfully!');

  } catch (error) {
    console.error('❌ API documentation testing failed:', error);
    process.exit(1);
  }
}

async function testDocumentationEndpoints(port: number) {
  const baseUrl = `http://localhost:${port}`;
  
  // Test endpoints to verify they respond
  const testEndpoints = [
    '/api',
    '/api/docs.json',
    '/api/docs/markdown',
    '/api/postman.json',
    '/api/sdk-examples',
    '/api/sdk-examples/javascript',
    '/api/endpoints'
  ];

  for (const endpoint of testEndpoints) {
    try {
      const response = await fetch(`${baseUrl}${endpoint}`);
      if (response.ok) {
        console.log(`✅ ${endpoint} - Status: ${response.status}`);
        
        // Log content type and size for some endpoints
        if (endpoint === '/api/docs/markdown') {
          const text = await response.text();
          console.log(`   - Content-Type: ${response.headers.get('content-type')}`);
          console.log(`   - Size: ${(text.length / 1024).toFixed(1)} KB`);
        } else if (endpoint.includes('json')) {
          const json = await response.json();
          console.log(`   - Content-Type: ${response.headers.get('content-type')}`);
          console.log(`   - Keys: ${Object.keys(json).join(', ')}`);
        }
      } else {
        console.log(`❌ ${endpoint} - Status: ${response.status}`);
      }
    } catch (error) {
      console.log(`❌ ${endpoint} - Error: ${error}`);
    }
  }

  // Test SDK examples for different languages
  const languages = ['javascript', 'python', 'php', 'curl'];
  for (const language of languages) {
    try {
      const response = await fetch(`${baseUrl}/api/sdk-examples/${language}`);
      if (response.ok) {
        const data = await response.json();
        console.log(`✅ SDK examples for ${language} - Examples: ${Object.keys(data.data.examples).length}`);
      } else {
        console.log(`❌ SDK examples for ${language} - Status: ${response.status}`);
      }
    } catch (error) {
      console.log(`❌ SDK examples for ${language} - Error: ${error}`);
    }
  }

  // Test specific endpoint documentation
  try {
    const response = await fetch(`${baseUrl}/api/endpoints/POST/customers`);
    if (response.ok) {
      const data = await response.json();
      console.log(`✅ Specific endpoint documentation - Method: ${data.data.method}, Path: ${data.data.path}`);
    } else {
      console.log(`❌ Specific endpoint documentation - Status: ${response.status}`);
    }
  } catch (error) {
    console.log(`❌ Specific endpoint documentation - Error: ${error}`);
  }
}

// Run the test if this script is executed directly
if (require.main === module) {
  testApiDocumentation().catch(console.error);
}

export { testApiDocumentation };
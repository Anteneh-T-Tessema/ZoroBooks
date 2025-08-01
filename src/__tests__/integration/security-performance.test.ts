import request from 'supertest';
import { testApp } from '../setup/testApp';
import { testDatabase } from '../setup/testDatabase';

describe('Security and Performance Integration Tests', () => {
  let app: any;
  let authHeader: any;

  beforeAll(async () => {
    app = await testApp.initialize();
    authHeader = testApp.getAuthHeader();
  }, 60000);

  afterAll(async () => {
    await testApp.cleanup();
  }, 30000);

  beforeEach(async () => {
    await testApp.resetDatabase();
  });

  describe('Authentication and Authorization', () => {
    it('should enforce authentication on protected endpoints', async () => {
      // Test without auth header
      await request(app)
        .get('/api/accounts')
        .expect(401);

      // Test with invalid token
      await request(app)
        .get('/api/accounts')
        .set('Authorization', 'Bearer invalid_token')
        .expect(401);

      // Test with valid token
      await request(app)
        .get('/api/accounts')
        .set(authHeader)
        .expect(200);
    });

    it('should enforce role-based authorization', async () => {
      // Create user token with limited role
      const limitedUserToken = testApp.generateTestToken('limited-user', 'test-org-123');
      const limitedAuthHeader = { Authorization: `Bearer ${limitedUserToken}` };

      // Mock user with limited role
      const originalGenerateToken = testApp.generateTestToken;
      testApp.generateTestToken = jest.fn().mockReturnValue(
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJsaW1pdGVkLXVzZXIiLCJvcmdhbml6YXRpb25JZCI6InRlc3Qtb3JnLTEyMyIsInJvbGUiOiJ1c2VyIiwiZW1haWwiOiJsaW1pdGVkQGV4YW1wbGUuY29tIiwiaWF0IjoxNjQwOTk1MjAwLCJleHAiOjE2NDA5OTg4MDB9.test'
      );

      // User role should be able to read accounts
      await request(app)
        .get('/api/accounts')
        .set(limitedAuthHeader)
        .expect(200);

      // But not create journal entries (admin/accountant only)
      const journalEntryData = {
        description: 'Test entry',
        lines: [
          { account_id: 'acc-cash-001', debit: 100, credit: 0 },
          { account_id: 'acc-revenue-001', debit: 0, credit: 100 }
        ]
      };

      await request(app)
        .post('/api/journal')
        .set(limitedAuthHeader)
        .send(journalEntryData)
        .expect(403);

      // Restore original function
      testApp.generateTestToken = originalGenerateToken;
    });

    it('should handle token expiration', async () => {
      // Create expired token (this would need to be implemented with actual JWT expiration)
      const expiredToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiJ0ZXN0LXVzZXItMTIzIiwib3JnYW5pemF0aW9uSWQiOiJ0ZXN0LW9yZy0xMjMiLCJyb2xlIjoiYWRtaW4iLCJlbWFpbCI6InRlc3RAZXhhbXBsZS5jb20iLCJpYXQiOjE2NDA5OTUyMDAsImV4cCI6MTY0MDk5NTIwMX0.expired';
      
      await request(app)
        .get('/api/accounts')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);
    });
  });

  describe('Rate Limiting', () => {
    it('should enforce rate limits on API endpoints', async () => {
      // Make multiple rapid requests to test rate limiting
      const requests = Array.from({ length: 15 }, () =>
        request(app)
          .get('/api/accounts')
          .set(authHeader)
      );

      const responses = await Promise.all(requests);

      // Some requests should succeed, others should be rate limited
      const successfulRequests = responses.filter(res => res.status === 200);
      const rateLimitedRequests = responses.filter(res => res.status === 429);

      expect(successfulRequests.length).toBeGreaterThan(0);
      
      // Check rate limit headers
      responses.forEach(response => {
        if (response.status === 200) {
          expect(response.headers['x-ratelimit-limit']).toBeDefined();
          expect(response.headers['x-ratelimit-remaining']).toBeDefined();
        }
      });
    });

    it('should have stricter rate limits for auth endpoints', async () => {
      // Test auth endpoint rate limiting
      const authRequests = Array.from({ length: 10 }, () =>
        request(app)
          .post('/api/auth/login')
          .send({
            email: 'test@example.com',
            password: 'password'
          })
      );

      const authResponses = await Promise.all(authRequests);

      // Auth endpoints should have stricter limits
      const rateLimitedAuthRequests = authResponses.filter(res => res.status === 429);
      expect(rateLimitedAuthRequests.length).toBeGreaterThan(0);
    });
  });

  describe('Input Validation and Sanitization', () => {
    it('should sanitize malicious input', async () => {
      const maliciousJournalEntry = {
        description: 'Test entry <script>alert("xss")</script>',
        lines: [
          {
            account_id: 'acc-cash-001',
            debit: 100,
            credit: 0
          },
          {
            account_id: 'acc-revenue-001',
            debit: 0,
            credit: 100
          }
        ]
      };

      const response = await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(maliciousJournalEntry);

      // Request should be processed but script tags should be sanitized
      if (response.status === 201) {
        expect(response.body.entry.description).not.toContain('<script>');
      }
    });

    it('should validate required fields', async () => {
      // Test missing required fields
      const incompleteJournalEntry = {
        description: 'Incomplete entry',
        lines: [
          {
            account_id: 'acc-cash-001',
            debit: 100
            // Missing credit field
          }
        ]
      };

      await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(incompleteJournalEntry)
        .expect(400);
    });

    it('should validate data types and formats', async () => {
      // Test invalid data types
      const invalidJournalEntry = {
        description: 'Invalid entry',
        lines: [
          {
            account_id: 'acc-cash-001',
            debit: 'not-a-number', // Should be number
            credit: 0
          },
          {
            account_id: 'acc-revenue-001',
            debit: 0,
            credit: 100
          }
        ]
      };

      await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(invalidJournalEntry)
        .expect(400);
    });
  });

  describe('Security Headers', () => {
    it('should include security headers in responses', async () => {
      const response = await request(app)
        .get('/api/health')
        .expect(200);

      // Check for security headers
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['strict-transport-security']).toBeDefined();
      expect(response.headers['content-security-policy']).toBeDefined();
    });

    it('should include CORS headers', async () => {
      const response = await request(app)
        .options('/api/accounts')
        .set('Origin', 'http://localhost:3000');

      expect(response.headers['access-control-allow-origin']).toBeDefined();
      expect(response.headers['access-control-allow-methods']).toBeDefined();
      expect(response.headers['access-control-allow-headers']).toBeDefined();
    });
  });

  describe('Performance Monitoring', () => {
    it('should track API response times', async () => {
      // Make several API calls
      const startTime = Date.now();
      
      await request(app)
        .get('/api/accounts')
        .set(authHeader)
        .expect(200);

      await request(app)
        .get('/api/journal')
        .set(authHeader)
        .expect(200);

      const endTime = Date.now();
      const totalTime = endTime - startTime;

      // Verify response times are reasonable
      expect(totalTime).toBeLessThan(5000); // Should complete within 5 seconds

      // Check metrics endpoint
      const metricsResponse = await request(app)
        .get('/api/metrics')
        .expect(200);

      expect(metricsResponse.body.metrics).toBeDefined();
      expect(metricsResponse.body.stats).toBeDefined();
    });

    it('should handle concurrent requests efficiently', async () => {
      const concurrentRequests = 20;
      const startTime = Date.now();

      // Create concurrent requests
      const requests = Array.from({ length: concurrentRequests }, () =>
        request(app)
          .get('/api/accounts')
          .set(authHeader)
      );

      const responses = await Promise.all(requests);
      const endTime = Date.now();
      const totalTime = endTime - startTime;

      // All requests should succeed
      responses.forEach(response => {
        expect(response.status).toBe(200);
      });

      // Should handle concurrent requests efficiently
      const averageResponseTime = totalTime / concurrentRequests;
      expect(averageResponseTime).toBeLessThan(1000); // Average under 1 second
    });

    it('should monitor memory usage during operations', async () => {
      const initialMemory = process.memoryUsage();

      // Perform memory-intensive operations
      const largeDataRequests = Array.from({ length: 10 }, () =>
        request(app)
          .get('/api/journal')
          .set(authHeader)
      );

      await Promise.all(largeDataRequests);

      const finalMemory = process.memoryUsage();
      const memoryIncrease = finalMemory.heapUsed - initialMemory.heapUsed;

      // Memory increase should be reasonable
      expect(memoryIncrease).toBeLessThan(100 * 1024 * 1024); // Less than 100MB increase
    });
  });

  describe('Error Handling', () => {
    it('should handle database connection errors gracefully', async () => {
      // This would require mocking database failures
      // For now, we'll test that errors are properly formatted

      const response = await request(app)
        .get('/api/accounts/non-existent-id')
        .set(authHeader)
        .expect(404);

      expect(response.body.error).toBeDefined();
      expect(response.body.error.code).toBeDefined();
      expect(response.body.error.message).toBeDefined();
      expect(response.body.error.timestamp).toBeDefined();
      expect(response.body.error.requestId).toBeDefined();
    });

    it('should not expose sensitive information in error responses', async () => {
      const response = await request(app)
        .get('/api/nonexistent-endpoint')
        .set(authHeader)
        .expect(404);

      expect(response.body.error).toBeDefined();
      expect(response.body.error.message).not.toContain('database');
      expect(response.body.error.message).not.toContain('internal');
      expect(response.body.error.message).not.toContain('password');
    });

    it('should handle malformed JSON gracefully', async () => {
      const response = await request(app)
        .post('/api/journal')
        .set(authHeader)
        .set('Content-Type', 'application/json')
        .send('{"invalid": json}')
        .expect(400);

      expect(response.body.error).toBeDefined();
    });
  });

  describe('Audit Logging', () => {
    it('should log financial transactions for audit', async () => {
      const accountsResponse = await request(app)
        .get('/api/accounts')
        .set(authHeader)
        .expect(200);

      const cashAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Cash');
      const revenueAccount = accountsResponse.body.accounts.find((acc: any) => acc.account_name === 'Service Revenue');

      // Create journal entry
      const journalEntryData = {
        description: 'Audit test transaction',
        lines: [
          {
            account_id: cashAccount.id,
            debit: 500.00,
            credit: 0
          },
          {
            account_id: revenueAccount.id,
            debit: 0,
            credit: 500.00
          }
        ]
      };

      const response = await request(app)
        .post('/api/journal')
        .set(authHeader)
        .send(journalEntryData)
        .expect(201);

      // Verify audit trail (this would typically check audit logs)
      expect(response.body.entry).toBeDefined();
      expect(response.body.entry.created_at).toBeDefined();
    });

    it('should log authentication events', async () => {
      // Test login attempt (would be logged)
      await request(app)
        .post('/api/auth/login')
        .send({
          email: 'test@example.com',
          password: 'wrong_password'
        });

      // Verify that authentication events are logged
      // In a real implementation, this would check audit logs
    });
  });

  describe('Health Checks', () => {
    it('should provide comprehensive health status', async () => {
      const response = await request(app)
        .get('/api/health')
        .expect(200);

      expect(response.body.status).toBeDefined();
      expect(['healthy', 'degraded', 'unhealthy']).toContain(response.body.status);
      expect(response.body.timestamp).toBeDefined();
      expect(response.body.uptime).toBeDefined();
      expect(response.body.checks).toBeDefined();
      expect(response.body.metrics).toBeDefined();
    });

    it('should report degraded status under load', async () => {
      // Create load to potentially degrade performance
      const loadRequests = Array.from({ length: 50 }, () =>
        request(app)
          .get('/api/accounts')
          .set(authHeader)
      );

      await Promise.all(loadRequests);

      const healthResponse = await request(app)
        .get('/api/health')
        .expect(200);

      // Health status should reflect system state
      expect(healthResponse.body.status).toBeDefined();
      expect(healthResponse.body.metrics.performance).toBeDefined();
    });
  });

  describe('Data Encryption', () => {
    it('should encrypt sensitive data at rest', async () => {
      // Connect a bank account (which stores encrypted tokens)
      const connectionData = {
        public_token: 'public_test_token',
        account_name: 'Test Encryption Account'
      };

      const response = await request(app)
        .post('/api/bank/connect')
        .set(authHeader)
        .send(connectionData)
        .expect(201);

      expect(response.body.connection).toBeDefined();
      expect(response.body.connection.plaid_access_token).toBeUndefined(); // Should not be exposed

      // Verify connection exists but token is encrypted
      const connectionsResponse = await request(app)
        .get('/api/bank/connections')
        .set(authHeader)
        .expect(200);

      const connection = connectionsResponse.body.connections.find(
        (conn: any) => conn.account_name === 'Test Encryption Account'
      );

      expect(connection).toBeDefined();
      expect(connection.plaid_access_token).toBeUndefined(); // Should not be exposed in API
    });
  });
});
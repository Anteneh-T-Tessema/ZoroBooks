import { testDatabase } from '../setup/testDatabase';
import { testApp } from '../setup/testApp';

// Global setup for integration tests
beforeAll(async () => {
  console.log('🚀 Starting integration test setup...');
  
  // Set test environment variables
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'error'; // Reduce log noise during tests
  process.env.ENCRYPTION_KEY = 'test-encryption-key-32-characters-long-for-testing-purposes';
  process.env.JWT_SECRET = 'test-jwt-secret-key-for-testing';
  
  console.log('✅ Integration test setup completed');
}, 120000); // 2 minute timeout for setup

// Global teardown for integration tests
afterAll(async () => {
  console.log('🧹 Starting integration test teardown...');
  
  try {
    await testApp.cleanup();
    await testDatabase.cleanup();
  } catch (error) {
    console.error('Error during test teardown:', error);
  }
  
  console.log('✅ Integration test teardown completed');
}, 60000); // 1 minute timeout for teardown

// Handle unhandled promise rejections in tests
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// Handle uncaught exceptions in tests
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
  process.exit(1);
});
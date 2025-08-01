module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/integration/**/*.test.ts'],
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.test.ts',
    '!src/**/__tests__/**',
    '!src/examples/**',
  ],
  setupFilesAfterEnv: [
    '<rootDir>/src/test-setup.ts',
    '<rootDir>/src/__tests__/integration/setup.ts'
  ],
  testTimeout: 60000, // 1 minute timeout for integration tests
  maxWorkers: 1, // Run integration tests sequentially to avoid database conflicts
  verbose: true,
  detectOpenHandles: true,
  forceExit: true,
  // Increase memory limit for integration tests
  maxConcurrency: 1,
  // Custom test environment setup
  globalSetup: undefined,
  globalTeardown: undefined,
};
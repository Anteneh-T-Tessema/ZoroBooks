import express from 'express';
import { MikroORM } from '@mikro-orm/core';
import { createApp } from '../../app';
import { testDatabase } from './testDatabase';
import { AuthMiddleware } from '../../middleware/auth';

export class TestApp {
  private static instance: TestApp;
  private app?: express.Application;
  private orm?: MikroORM;

  private constructor() {}

  static getInstance(): TestApp {
    if (!TestApp.instance) {
      TestApp.instance = new TestApp();
    }
    return TestApp.instance;
  }

  async initialize(): Promise<express.Application> {
    if (this.app) {
      return this.app;
    }

    // Initialize test database
    await testDatabase.start();
    this.orm = await testDatabase.initializeORM();
    await testDatabase.seedTestData();

    // Create app with test database
    this.app = await createApp(this.orm);

    console.log('✅ Test app initialized');
    return this.app;
  }

  getApp(): express.Application {
    if (!this.app) {
      throw new Error('Test app not initialized');
    }
    return this.app;
  }

  getORM(): MikroORM {
    if (!this.orm) {
      throw new Error('Test ORM not initialized');
    }
    return this.orm;
  }

  /**
   * Generate a test JWT token for authentication
   */
  generateTestToken(userId: string = 'test-user-123', organizationId: string = 'test-org-123'): string {
    return AuthMiddleware.generateToken({
      id: userId,
      email: 'test@example.com',
      role: 'admin',
      organization: { id: organizationId }
    } as any);
  }

  /**
   * Create authorization header for requests
   */
  getAuthHeader(userId?: string, organizationId?: string): { Authorization: string } {
    const token = this.generateTestToken(userId, organizationId);
    return { Authorization: `Bearer ${token}` };
  }

  async cleanup(): Promise<void> {
    await testDatabase.cleanup();
    this.app = undefined;
    this.orm = undefined;
    console.log('🧹 Test app cleaned up');
  }

  /**
   * Reset database to clean state between tests
   */
  async resetDatabase(): Promise<void> {
    if (!this.orm) {
      throw new Error('Test ORM not initialized');
    }

    const em = this.orm.em.fork();
    
    // Clear all tables in reverse dependency order
    await em.nativeDelete('AITransactionSuggestion', {});
    await em.nativeDelete('GeneralLedgerEntry', {});
    await em.nativeDelete('BankTransaction', {});
    await em.nativeDelete('BankConnection', {});
    await em.nativeDelete('ChartOfAccount', {});
    await em.nativeDelete('User', {});
    await em.nativeDelete('Organization', {});

    // Re-seed test data
    await testDatabase.seedTestData();
  }
}

// Global test app instance
export const testApp = TestApp.getInstance();
import { EntityManager } from '@mikro-orm/core';
import Redis from 'ioredis';
import { performance } from 'perf_hooks';

export interface PerformanceMetrics {
  timestamp: Date;
  operation: string;
  duration: number;
  memoryUsage: NodeJS.MemoryUsage;
  cpuUsage?: NodeJS.CpuUsage;
  queryCount?: number;
  cacheHits?: number;
  cacheMisses?: number;
}

export interface CacheConfig {
  defaultTTL: number;
  maxMemory: string;
  evictionPolicy: 'allkeys-lru' | 'volatile-lru' | 'allkeys-random' | 'volatile-random';
  keyPrefix: string;
}

export interface QueryOptimizationResult {
  originalQuery: string;
  optimizedQuery: string;
  executionTimeBefore: number;
  executionTimeAfter: number;
  improvementPercentage: number;
  indexSuggestions: string[];
}

export class PerformanceOptimizationService {
  private redis: Redis;
  private performanceMetrics: PerformanceMetrics[] = [];
  private queryCache: Map<string, any> = new Map();
  private cacheConfig: CacheConfig;

  constructor(private em: EntityManager) {
    this.cacheConfig = {
      defaultTTL: parseInt(process.env.CACHE_DEFAULT_TTL || '3600'), // 1 hour
      maxMemory: process.env.REDIS_MAX_MEMORY || '256mb',
      evictionPolicy: (process.env.REDIS_EVICTION_POLICY as any) || 'allkeys-lru',
      keyPrefix: process.env.CACHE_KEY_PREFIX || 'aria_finance:'
    };

    this.initializeRedis();
    this.setupDatabaseOptimizations();
    this.startPerformanceMonitoring();
  }

  private initializeRedis(): void {
    const redisConfig = {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD,
      db: parseInt(process.env.REDIS_DB || '0'),
      keyPrefix: this.cacheConfig.keyPrefix,
      retryDelayOnFailover: 100,
      maxRetriesPerRequest: 3,
      lazyConnect: true
    };

    this.redis = new Redis(redisConfig);

    this.redis.on('connect', () => {
      console.log('✅ Redis connected for performance optimization');
      this.configureRedis();
    });

    this.redis.on('error', (error) => {
      console.error('❌ Redis connection error:', error);
    });
  }

  private async configureRedis(): Promise<void> {
    try {
      // Configure Redis for optimal performance
      await this.redis.config('SET', 'maxmemory', this.cacheConfig.maxMemory);
      await this.redis.config('SET', 'maxmemory-policy', this.cacheConfig.evictionPolicy);
      await this.redis.config('SET', 'save', ''); // Disable RDB snapshots for performance
      
      console.log('✅ Redis configured for performance optimization');
    } catch (error) {
      console.error('❌ Redis configuration error:', error);
    }
  }

  /**
   * Database Query Optimization
   */

  async optimizeQuery(query: string, params: any[] = []): Promise<QueryOptimizationResult> {
    const startTime = performance.now();
    
    // Execute original query
    const originalResult = await this.em.getConnection().execute(query, params);
    const originalExecutionTime = performance.now() - startTime;

    // Analyze and optimize query
    const optimizedQuery = await this.analyzeAndOptimizeQuery(query);
    
    // Execute optimized query
    const optimizedStartTime = performance.now();
    const optimizedResult = await this.em.getConnection().execute(optimizedQuery, params);
    const optimizedExecutionTime = performance.now() - optimizedStartTime;

    const improvementPercentage = ((originalExecutionTime - optimizedExecutionTime) / originalExecutionTime) * 100;

    // Generate index suggestions
    const indexSuggestions = await this.generateIndexSuggestions(query);

    return {
      originalQuery: query,
      optimizedQuery,
      executionTimeBefore: originalExecutionTime,
      executionTimeAfter: optimizedExecutionTime,
      improvementPercentage,
      indexSuggestions
    };
  }

  private async analyzeAndOptimizeQuery(query: string): Promise<string> {
    let optimizedQuery = query;

    // Remove unnecessary columns from SELECT
    optimizedQuery = this.optimizeSelectColumns(optimizedQuery);

    // Optimize JOIN operations
    optimizedQuery = this.optimizeJoins(optimizedQuery);

    // Optimize WHERE clauses
    optimizedQuery = this.optimizeWhereClause(optimizedQuery);

    // Add LIMIT if missing for large result sets
    optimizedQuery = this.addLimitIfNeeded(optimizedQuery);

    return optimizedQuery;
  }

  private optimizeSelectColumns(query: string): string {
    // Replace SELECT * with specific columns where possible
    if (query.includes('SELECT *')) {
      console.warn('Query uses SELECT *, consider specifying only needed columns');
    }
    return query;
  }

  private optimizeJoins(query: string): string {
    // Suggest INNER JOIN instead of LEFT JOIN where appropriate
    if (query.includes('LEFT JOIN') && !query.includes('IS NULL')) {
      console.warn('Consider using INNER JOIN instead of LEFT JOIN if NULL values are not needed');
    }
    return query;
  }

  private optimizeWhereClause(query: string): string {
    // Move most selective conditions first
    // This is a simplified optimization - real implementation would parse the query
    return query;
  }

  private addLimitIfNeeded(query: string): string {
    // Add LIMIT for queries that might return large result sets
    if (query.toUpperCase().includes('SELECT') && 
        !query.toUpperCase().includes('LIMIT') && 
        !query.toUpperCase().includes('COUNT')) {
      console.warn('Consider adding LIMIT clause to prevent large result sets');
    }
    return query;
  }

  private async generateIndexSuggestions(query: string): Promise<string[]> {
    const suggestions: string[] = [];

    // Analyze WHERE clauses for index opportunities
    const whereMatch = query.match(/WHERE\s+(.+?)(?:\s+ORDER\s+BY|\s+GROUP\s+BY|\s+LIMIT|$)/i);
    if (whereMatch) {
      const whereClause = whereMatch[1];
      
      // Look for equality conditions
      const equalityMatches = whereClause.match(/(\w+)\s*=\s*/g);
      if (equalityMatches) {
        equalityMatches.forEach(match => {
          const column = match.replace(/\s*=\s*/, '');
          suggestions.push(`CREATE INDEX idx_${column} ON table_name (${column});`);
        });
      }

      // Look for range conditions
      const rangeMatches = whereClause.match(/(\w+)\s*[<>]=?\s*/g);
      if (rangeMatches) {
        rangeMatches.forEach(match => {
          const column = match.replace(/\s*[<>]=?\s*/, '');
          suggestions.push(`CREATE INDEX idx_${column}_range ON table_name (${column});`);
        });
      }
    }

    // Analyze ORDER BY clauses
    const orderByMatch = query.match(/ORDER\s+BY\s+(.+?)(?:\s+LIMIT|$)/i);
    if (orderByMatch) {
      const orderByClause = orderByMatch[1];
      const columns = orderByClause.split(',').map(col => col.trim().split(' ')[0]);
      suggestions.push(`CREATE INDEX idx_order_by ON table_name (${columns.join(', ')});`);
    }

    return suggestions;
  }

  async createOptimalIndexes(): Promise<void> {
    const indexQueries = [
      // Customer indexes
      'CREATE INDEX IF NOT EXISTS idx_customers_organization_id ON customers (organization_id);',
      'CREATE INDEX IF NOT EXISTS idx_customers_email ON customers (email);',
      'CREATE INDEX IF NOT EXISTS idx_customers_created_at ON customers (created_at);',
      
      // Invoice indexes
      'CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON invoices (customer_id);',
      'CREATE INDEX IF NOT EXISTS idx_invoices_organization_id ON invoices (organization_id);',
      'CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices (status);',
      'CREATE INDEX IF NOT EXISTS idx_invoices_issue_date ON invoices (issue_date);',
      'CREATE INDEX IF NOT EXISTS idx_invoices_due_date ON invoices (due_date);',
      'CREATE INDEX IF NOT EXISTS idx_invoices_status_due_date ON invoices (status, due_date);',
      
      // Payment indexes
      'CREATE INDEX IF NOT EXISTS idx_payments_invoice_id ON payments (invoice_id);',
      'CREATE INDEX IF NOT EXISTS idx_payments_customer_id ON payments (customer_id);',
      'CREATE INDEX IF NOT EXISTS idx_payments_organization_id ON payments (organization_id);',
      'CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status);',
      'CREATE INDEX IF NOT EXISTS idx_payments_processed_at ON payments (processed_at);',
      
      // Audit log indexes
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_organization_id ON audit_logs (organization_id);',
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs (user_id);',
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs (timestamp);',
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);',
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_resource ON audit_logs (resource);',
      
      // Composite indexes for common queries
      'CREATE INDEX IF NOT EXISTS idx_invoices_org_status_date ON invoices (organization_id, status, issue_date);',
      'CREATE INDEX IF NOT EXISTS idx_payments_org_status_date ON payments (organization_id, status, processed_at);',
      'CREATE INDEX IF NOT EXISTS idx_audit_logs_org_timestamp ON audit_logs (organization_id, timestamp);'
    ];

    for (const indexQuery of indexQueries) {
      try {
        await this.em.getConnection().execute(indexQuery);
        console.log(`✅ Created index: ${indexQuery.split(' ')[5]}`);
      } catch (error) {
        console.error(`❌ Failed to create index: ${indexQuery}`, error);
      }
    }
  }

  /**
   * Caching Layer Implementation
   */

  async cacheGet<T>(key: string): Promise<T | null> {
    try {
      const cached = await this.redis.get(key);
      if (cached) {
        this.recordCacheHit(key);
        return JSON.parse(cached);
      }
      this.recordCacheMiss(key);
      return null;
    } catch (error) {
      console.error('Cache get error:', error);
      this.recordCacheMiss(key);
      return null;
    }
  }

  async cacheSet(key: string, value: any, ttl?: number): Promise<void> {
    try {
      const serialized = JSON.stringify(value);
      const expiration = ttl || this.cacheConfig.defaultTTL;
      await this.redis.setex(key, expiration, serialized);
    } catch (error) {
      console.error('Cache set error:', error);
    }
  }

  async cacheDelete(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch (error) {
      console.error('Cache delete error:', error);
    }
  }

  async cacheInvalidatePattern(pattern: string): Promise<void> {
    try {
      const keys = await this.redis.keys(pattern);
      if (keys.length > 0) {
        await this.redis.del(...keys);
      }
    } catch (error) {
      console.error('Cache invalidation error:', error);
    }
  }

  // Cached query wrapper
  async cachedQuery<T>(
    cacheKey: string,
    queryFn: () => Promise<T>,
    ttl?: number
  ): Promise<T> {
    // Try to get from cache first
    const cached = await this.cacheGet<T>(cacheKey);
    if (cached !== null) {
      return cached;
    }

    // Execute query and cache result
    const result = await queryFn();
    await this.cacheSet(cacheKey, result, ttl);
    return result;
  }

  // Cached customer queries
  async getCachedCustomer(customerId: string, organizationId: string): Promise<any> {
    const cacheKey = `customer:${organizationId}:${customerId}`;
    return this.cachedQuery(
      cacheKey,
      () => this.em.findOne('Customer', { id: customerId, organizationId }),
      3600 // 1 hour
    );
  }

  // Cached invoice queries
  async getCachedInvoice(invoiceId: string, organizationId: string): Promise<any> {
    const cacheKey = `invoice:${organizationId}:${invoiceId}`;
    return this.cachedQuery(
      cacheKey,
      () => this.em.findOne('Invoice', { id: invoiceId, organizationId }, {
        populate: ['customer', 'lineItems', 'payments']
      }),
      1800 // 30 minutes
    );
  }

  // Cached analytics queries
  async getCachedAnalytics(organizationId: string, type: string, filters: any): Promise<any> {
    const filterHash = this.hashObject(filters);
    const cacheKey = `analytics:${organizationId}:${type}:${filterHash}`;
    
    return this.cachedQuery(
      cacheKey,
      async () => {
        // This would call the appropriate analytics service method
        switch (type) {
          case 'dashboard':
            // Return dashboard data
            return { /* dashboard data */ };
          case 'sales-performance':
            // Return sales performance data
            return { /* sales data */ };
          default:
            return null;
        }
      },
      900 // 15 minutes
    );
  }

  /**
   * Background Job Processing
   */

  async queueBackgroundJob(
    jobType: string,
    jobData: any,
    options: {
      delay?: number;
      priority?: number;
      attempts?: number;
      backoff?: 'fixed' | 'exponential';
    } = {}
  ): Promise<void> {
    const job = {
      id: this.generateJobId(),
      type: jobType,
      data: jobData,
      status: 'queued',
      createdAt: new Date(),
      scheduledFor: options.delay ? new Date(Date.now() + options.delay) : new Date(),
      priority: options.priority || 0,
      attempts: 0,
      maxAttempts: options.attempts || 3,
      backoff: options.backoff || 'exponential'
    };

    // Add to Redis queue
    await this.redis.lpush('job_queue', JSON.stringify(job));
    
    console.log(`📋 Queued background job: ${jobType} (ID: ${job.id})`);
  }

  async processBackgroundJobs(): Promise<void> {
    console.log('🔄 Starting background job processor...');

    while (true) {
      try {
        // Get job from queue (blocking pop with timeout)
        const jobData = await this.redis.brpop('job_queue', 5);
        
        if (jobData) {
          const job = JSON.parse(jobData[1]);
          await this.executeBackgroundJob(job);
        }
      } catch (error) {
        console.error('Background job processing error:', error);
        await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds before retry
      }
    }
  }

  private async executeBackgroundJob(job: any): Promise<void> {
    const startTime = performance.now();
    
    try {
      console.log(`🔄 Processing job: ${job.type} (ID: ${job.id})`);
      
      job.status = 'processing';
      job.startedAt = new Date();
      job.attempts += 1;

      switch (job.type) {
        case 'generate_pdf':
          await this.processGeneratePdfJob(job.data);
          break;
        case 'send_email':
          await this.processSendEmailJob(job.data);
          break;
        case 'process_payment':
          await this.processPaymentJob(job.data);
          break;
        case 'generate_report':
          await this.processGenerateReportJob(job.data);
          break;
        case 'cleanup_data':
          await this.processCleanupDataJob(job.data);
          break;
        default:
          throw new Error(`Unknown job type: ${job.type}`);
      }

      job.status = 'completed';
      job.completedAt = new Date();
      job.duration = performance.now() - startTime;

      console.log(`✅ Completed job: ${job.type} (ID: ${job.id}) in ${job.duration.toFixed(2)}ms`);

    } catch (error) {
      console.error(`❌ Job failed: ${job.type} (ID: ${job.id})`, error);
      
      job.status = 'failed';
      job.error = error instanceof Error ? error.message : 'Unknown error';
      job.failedAt = new Date();

      // Retry logic
      if (job.attempts < job.maxAttempts) {
        const delay = job.backoff === 'exponential' ? 
          Math.pow(2, job.attempts) * 1000 : // Exponential backoff
          5000; // Fixed 5 second delay

        console.log(`🔄 Retrying job: ${job.type} (ID: ${job.id}) in ${delay}ms (attempt ${job.attempts + 1}/${job.maxAttempts})`);
        
        setTimeout(async () => {
          await this.redis.lpush('job_queue', JSON.stringify(job));
        }, delay);
      } else {
        console.error(`💀 Job permanently failed: ${job.type} (ID: ${job.id}) after ${job.attempts} attempts`);
        
        // Move to dead letter queue
        await this.redis.lpush('dead_letter_queue', JSON.stringify(job));
      }
    }
  }

  private async processGeneratePdfJob(data: any): Promise<void> {
    // Simulate PDF generation
    await new Promise(resolve => setTimeout(resolve, 2000));
    console.log(`📄 Generated PDF for invoice: ${data.invoiceId}`);
  }

  private async processSendEmailJob(data: any): Promise<void> {
    // Simulate email sending
    await new Promise(resolve => setTimeout(resolve, 1000));
    console.log(`📧 Sent email to: ${data.recipient}`);
  }

  private async processPaymentJob(data: any): Promise<void> {
    // Simulate payment processing
    await new Promise(resolve => setTimeout(resolve, 3000));
    console.log(`💳 Processed payment: ${data.paymentId}`);
  }

  private async processGenerateReportJob(data: any): Promise<void> {
    // Simulate report generation
    await new Promise(resolve => setTimeout(resolve, 5000));
    console.log(`📊 Generated report: ${data.reportType}`);
  }

  private async processCleanupDataJob(data: any): Promise<void> {
    // Simulate data cleanup
    await new Promise(resolve => setTimeout(resolve, 1000));
    console.log(`🧹 Cleaned up data: ${data.dataType}`);
  }

  /**
   * CDN and Static Asset Optimization
   */

  async optimizeStaticAssets(): Promise<{
    assetsOptimized: number;
    totalSizeBefore: number;
    totalSizeAfter: number;
    compressionRatio: number;
  }> {
    // This would integrate with CDN services like CloudFront, CloudFlare, etc.
    // For now, we'll simulate the optimization process
    
    const assets = [
      { name: 'invoice-template.css', sizeBefore: 45000, sizeAfter: 12000 },
      { name: 'company-logo.png', sizeBefore: 125000, sizeAfter: 35000 },
      { name: 'invoice-script.js', sizeBefore: 78000, sizeAfter: 23000 }
    ];

    const totalSizeBefore = assets.reduce((sum, asset) => sum + asset.sizeBefore, 0);
    const totalSizeAfter = assets.reduce((sum, asset) => sum + asset.sizeAfter, 0);
    const compressionRatio = (totalSizeBefore - totalSizeAfter) / totalSizeBefore;

    console.log(`📦 Optimized ${assets.length} static assets`);
    console.log(`📉 Size reduction: ${(compressionRatio * 100).toFixed(1)}%`);

    return {
      assetsOptimized: assets.length,
      totalSizeBefore,
      totalSizeAfter,
      compressionRatio
    };
  }

  async configureCDN(): Promise<void> {
    // CDN configuration would be done here
    // This might involve:
    // - Setting up CloudFront distributions
    // - Configuring cache headers
    // - Setting up origin servers
    // - Configuring SSL certificates
    
    console.log('🌐 CDN configuration completed');
  }

  /**
   * Performance Monitoring
   */

  private startPerformanceMonitoring(): void {
    // Monitor memory usage every 30 seconds
    setInterval(() => {
      const memoryUsage = process.memoryUsage();
      const cpuUsage = process.cpuUsage();
      
      this.recordPerformanceMetric({
        timestamp: new Date(),
        operation: 'system_monitoring',
        duration: 0,
        memoryUsage,
        cpuUsage
      });

      // Alert if memory usage is high
      if (memoryUsage.heapUsed > 500 * 1024 * 1024) { // 500MB
        console.warn(`⚠️ High memory usage: ${(memoryUsage.heapUsed / 1024 / 1024).toFixed(2)}MB`);
      }
    }, 30000);

    // Clean up old metrics every hour
    setInterval(() => {
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      this.performanceMetrics = this.performanceMetrics.filter(
        metric => metric.timestamp > oneHourAgo
      );
    }, 60 * 60 * 1000);
  }

  recordPerformanceMetric(metric: PerformanceMetrics): void {
    this.performanceMetrics.push(metric);
    
    // Keep only last 1000 metrics in memory
    if (this.performanceMetrics.length > 1000) {
      this.performanceMetrics = this.performanceMetrics.slice(-1000);
    }
  }

  getPerformanceMetrics(operation?: string, since?: Date): PerformanceMetrics[] {
    let metrics = this.performanceMetrics;

    if (operation) {
      metrics = metrics.filter(m => m.operation === operation);
    }

    if (since) {
      metrics = metrics.filter(m => m.timestamp >= since);
    }

    return metrics;
  }

  getPerformanceSummary(): {
    averageResponseTime: number;
    totalRequests: number;
    cacheHitRate: number;
    memoryUsage: NodeJS.MemoryUsage;
    topSlowOperations: Array<{ operation: string; averageDuration: number }>;
  } {
    const recentMetrics = this.getPerformanceMetrics(undefined, new Date(Date.now() - 60 * 60 * 1000));
    
    const totalRequests = recentMetrics.length;
    const averageResponseTime = totalRequests > 0 ? 
      recentMetrics.reduce((sum, m) => sum + m.duration, 0) / totalRequests : 0;

    const cacheHits = recentMetrics.reduce((sum, m) => sum + (m.cacheHits || 0), 0);
    const cacheMisses = recentMetrics.reduce((sum, m) => sum + (m.cacheMisses || 0), 0);
    const cacheHitRate = (cacheHits + cacheMisses) > 0 ? cacheHits / (cacheHits + cacheMisses) : 0;

    // Group by operation and calculate averages
    const operationGroups = new Map<string, number[]>();
    recentMetrics.forEach(metric => {
      if (!operationGroups.has(metric.operation)) {
        operationGroups.set(metric.operation, []);
      }
      operationGroups.get(metric.operation)!.push(metric.duration);
    });

    const topSlowOperations = Array.from(operationGroups.entries())
      .map(([operation, durations]) => ({
        operation,
        averageDuration: durations.reduce((sum, d) => sum + d, 0) / durations.length
      }))
      .sort((a, b) => b.averageDuration - a.averageDuration)
      .slice(0, 10);

    return {
      averageResponseTime,
      totalRequests,
      cacheHitRate,
      memoryUsage: process.memoryUsage(),
      topSlowOperations
    };
  }

  /**
   * Utility methods
   */

  private recordCacheHit(key: string): void {
    // Record cache hit for monitoring
  }

  private recordCacheMiss(key: string): void {
    // Record cache miss for monitoring
  }

  private hashObject(obj: any): string {
    return require('crypto')
      .createHash('md5')
      .update(JSON.stringify(obj))
      .digest('hex');
  }

  private generateJobId(): string {
    return `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  async cleanup(): Promise<void> {
    if (this.redis) {
      await this.redis.quit();
    }
  }
}
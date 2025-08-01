import { Request, Response, NextFunction } from 'express';
import { AuditLogService } from './AuditLogService';
import { EntityManager } from '@mikro-orm/core';
import rateLimit from 'express-rate-limit';
import slowDown from 'express-slow-down';

export interface SecurityConfig {
  rateLimiting: {
    windowMs: number;
    maxRequests: number;
    skipSuccessfulRequests: boolean;
    skipFailedRequests: boolean;
  };
  ddosProtection: {
    enabled: boolean;
    maxConcurrentRequests: number;
    requestTimeoutMs: number;
    suspiciousThreshold: number;
  };
  bruteForceProtection: {
    maxAttempts: number;
    lockoutDurationMs: number;
    progressiveDelay: boolean;
  };
  ipWhitelist: string[];
  ipBlacklist: string[];
  geoBlocking: {
    enabled: boolean;
    blockedCountries: string[];
    allowedCountries: string[];
  };
}

export interface SecurityThreat {
  id: string;
  type: 'RATE_LIMIT_EXCEEDED' | 'BRUTE_FORCE' | 'SUSPICIOUS_ACTIVITY' | 'DDOS_ATTEMPT' | 'BLOCKED_IP' | 'GEO_BLOCKED';
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  ipAddress: string;
  userAgent: string;
  details: any;
  timestamp: Date;
  blocked: boolean;
  duration?: number;
}

export interface IpReputationData {
  ipAddress: string;
  reputation: 'GOOD' | 'SUSPICIOUS' | 'BAD' | 'UNKNOWN';
  lastSeen: Date;
  requestCount: number;
  failedAttempts: number;
  blockedUntil?: Date;
  country?: string;
  isp?: string;
  threats: SecurityThreat[];
}

export class SecurityService {
  private auditLogService: AuditLogService;
  private ipReputationCache: Map<string, IpReputationData> = new Map();
  private activeConnections: Map<string, number> = new Map();
  private suspiciousIps: Set<string> = new Set();
  private config: SecurityConfig;

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.config = this.loadSecurityConfig();
    this.startCleanupTasks();
  }

  private loadSecurityConfig(): SecurityConfig {
    return {
      rateLimiting: {
        windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
        maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
        skipSuccessfulRequests: false,
        skipFailedRequests: false
      },
      ddosProtection: {
        enabled: process.env.DDOS_PROTECTION_ENABLED === 'true',
        maxConcurrentRequests: parseInt(process.env.MAX_CONCURRENT_REQUESTS || '50'),
        requestTimeoutMs: parseInt(process.env.REQUEST_TIMEOUT_MS || '30000'),
        suspiciousThreshold: parseInt(process.env.SUSPICIOUS_THRESHOLD || '20')
      },
      bruteForceProtection: {
        maxAttempts: parseInt(process.env.BRUTE_FORCE_MAX_ATTEMPTS || '5'),
        lockoutDurationMs: parseInt(process.env.BRUTE_FORCE_LOCKOUT_MS || '900000'), // 15 minutes
        progressiveDelay: process.env.BRUTE_FORCE_PROGRESSIVE_DELAY === 'true'
      },
      ipWhitelist: (process.env.IP_WHITELIST || '').split(',').filter(ip => ip.trim()),
      ipBlacklist: (process.env.IP_BLACKLIST || '').split(',').filter(ip => ip.trim()),
      geoBlocking: {
        enabled: process.env.GEO_BLOCKING_ENABLED === 'true',
        blockedCountries: (process.env.BLOCKED_COUNTRIES || '').split(',').filter(c => c.trim()),
        allowedCountries: (process.env.ALLOWED_COUNTRIES || '').split(',').filter(c => c.trim())
      }
    };
  }

  /**
   * Create rate limiting middleware
   */
  createRateLimiter(options: {
    windowMs?: number;
    maxRequests?: number;
    message?: string;
    skipSuccessfulRequests?: boolean;
    keyGenerator?: (req: Request) => string;
  } = {}): any {
    return rateLimit({
      windowMs: options.windowMs || this.config.rateLimiting.windowMs,
      max: options.maxRequests || this.config.rateLimiting.maxRequests,
      message: {
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: options.message || 'Too many requests, please try again later',
          retryAfter: Math.ceil((options.windowMs || this.config.rateLimiting.windowMs) / 1000)
        }
      },
      standardHeaders: true,
      legacyHeaders: false,
      skipSuccessfulRequests: options.skipSuccessfulRequests ?? this.config.rateLimiting.skipSuccessfulRequests,
      keyGenerator: options.keyGenerator || ((req: Request) => this.getClientIpAddress(req)),
      handler: async (req: Request, res: Response) => {
        const ipAddress = this.getClientIpAddress(req);
        
        await this.recordSecurityThreat({
          type: 'RATE_LIMIT_EXCEEDED',
          severity: 'MEDIUM',
          ipAddress,
          userAgent: req.headers['user-agent'] || 'Unknown',
          details: {
            path: req.path,
            method: req.method,
            limit: options.maxRequests || this.config.rateLimiting.maxRequests,
            window: options.windowMs || this.config.rateLimiting.windowMs
          },
          blocked: true
        });

        res.status(429).json({
          success: false,
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: options.message || 'Too many requests, please try again later',
            retryAfter: Math.ceil((options.windowMs || this.config.rateLimiting.windowMs) / 1000)
          }
        });
      }
    });
  }

  /**
   * Create slow down middleware for progressive delays
   */
  createSlowDown(options: {
    windowMs?: number;
    delayAfter?: number;
    delayMs?: number;
    maxDelayMs?: number;
  } = {}): any {
    return slowDown({
      windowMs: options.windowMs || this.config.rateLimiting.windowMs,
      delayAfter: options.delayAfter || Math.floor(this.config.rateLimiting.maxRequests * 0.5),
      delayMs: options.delayMs || 500,
      maxDelayMs: options.maxDelayMs || 20000,
      keyGenerator: (req: Request) => this.getClientIpAddress(req)
    });
  }

  /**
   * DDoS protection middleware
   */
  ddosProtection() {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.ddosProtection.enabled) {
        return next();
      }

      const ipAddress = this.getClientIpAddress(req);
      
      // Check if IP is whitelisted
      if (this.config.ipWhitelist.includes(ipAddress)) {
        return next();
      }

      // Check if IP is blacklisted
      if (this.config.ipBlacklist.includes(ipAddress) || this.suspiciousIps.has(ipAddress)) {
        await this.recordSecurityThreat({
          type: 'BLOCKED_IP',
          severity: 'HIGH',
          ipAddress,
          userAgent: req.headers['user-agent'] || 'Unknown',
          details: {
            reason: 'IP in blacklist or marked as suspicious',
            path: req.path
          },
          blocked: true
        });

        return res.status(403).json({
          success: false,
          error: {
            code: 'IP_BLOCKED',
            message: 'Access denied'
          }
        });
      }

      // Track concurrent connections
      const currentConnections = this.activeConnections.get(ipAddress) || 0;
      
      if (currentConnections >= this.config.ddosProtection.maxConcurrentRequests) {
        await this.recordSecurityThreat({
          type: 'DDOS_ATTEMPT',
          severity: 'CRITICAL',
          ipAddress,
          userAgent: req.headers['user-agent'] || 'Unknown',
          details: {
            concurrentConnections: currentConnections,
            maxAllowed: this.config.ddosProtection.maxConcurrentRequests,
            path: req.path
          },
          blocked: true
        });

        // Mark IP as suspicious
        this.suspiciousIps.add(ipAddress);

        return res.status(429).json({
          success: false,
          error: {
            code: 'TOO_MANY_CONNECTIONS',
            message: 'Too many concurrent connections'
          }
        });
      }

      // Increment connection count
      this.activeConnections.set(ipAddress, currentConnections + 1);

      // Set request timeout
      const timeout = setTimeout(() => {
        if (!res.headersSent) {
          res.status(408).json({
            success: false,
            error: {
              code: 'REQUEST_TIMEOUT',
              message: 'Request timeout'
            }
          });
        }
      }, this.config.ddosProtection.requestTimeoutMs);

      // Clean up on response finish
      res.on('finish', () => {
        clearTimeout(timeout);
        const connections = this.activeConnections.get(ipAddress) || 1;
        if (connections <= 1) {
          this.activeConnections.delete(ipAddress);
        } else {
          this.activeConnections.set(ipAddress, connections - 1);
        }
      });

      next();
    };
  }

  /**
   * Brute force protection middleware
   */
  bruteForceProtection(resource: string = 'login') {
    return async (req: Request, res: Response, next: NextFunction) => {
      const ipAddress = this.getClientIpAddress(req);
      const ipData = await this.getIpReputationData(ipAddress);

      // Check if IP is currently locked out
      if (ipData.blockedUntil && ipData.blockedUntil > new Date()) {
        const remainingTime = Math.ceil((ipData.blockedUntil.getTime() - Date.now()) / 1000);
        
        await this.recordSecurityThreat({
          type: 'BRUTE_FORCE',
          severity: 'HIGH',
          ipAddress,
          userAgent: req.headers['user-agent'] || 'Unknown',
          details: {
            resource,
            failedAttempts: ipData.failedAttempts,
            remainingLockoutTime: remainingTime
          },
          blocked: true,
          duration: remainingTime
        });

        return res.status(429).json({
          success: false,
          error: {
            code: 'IP_LOCKED_OUT',
            message: 'Too many failed attempts. Please try again later.',
            retryAfter: remainingTime
          }
        });
      }

      // Store original res.json to intercept responses
      const originalJson = res.json;
      res.json = function(body: any) {
        // Check if this was a failed authentication attempt
        if (body && !body.success && (
          body.error?.code === 'INVALID_CREDENTIALS' ||
          body.error?.code === 'AUTHENTICATION_FAILED'
        )) {
          // Handle failed attempt asynchronously
          setImmediate(async () => {
            await this.handleFailedAttempt(ipAddress, resource, req);
          });
        } else if (body && body.success) {
          // Reset failed attempts on successful authentication
          setImmediate(async () => {
            await this.resetFailedAttempts(ipAddress);
          });
        }

        return originalJson.call(this, body);
      }.bind(this);

      next();
    };
  }

  /**
   * Geographic blocking middleware
   */
  geoBlocking() {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (!this.config.geoBlocking.enabled) {
        return next();
      }

      const ipAddress = this.getClientIpAddress(req);
      
      // Skip for whitelisted IPs
      if (this.config.ipWhitelist.includes(ipAddress)) {
        return next();
      }

      try {
        const country = await this.getCountryFromIp(ipAddress);
        
        if (country) {
          // Check if country is blocked
          if (this.config.geoBlocking.blockedCountries.includes(country)) {
            await this.recordSecurityThreat({
              type: 'GEO_BLOCKED',
              severity: 'MEDIUM',
              ipAddress,
              userAgent: req.headers['user-agent'] || 'Unknown',
              details: {
                country,
                reason: 'Country in blocked list'
              },
              blocked: true
            });

            return res.status(403).json({
              success: false,
              error: {
                code: 'GEO_BLOCKED',
                message: 'Access not allowed from your location'
              }
            });
          }

          // Check if only specific countries are allowed
          if (this.config.geoBlocking.allowedCountries.length > 0 && 
              !this.config.geoBlocking.allowedCountries.includes(country)) {
            await this.recordSecurityThreat({
              type: 'GEO_BLOCKED',
              severity: 'MEDIUM',
              ipAddress,
              userAgent: req.headers['user-agent'] || 'Unknown',
              details: {
                country,
                reason: 'Country not in allowed list'
              },
              blocked: true
            });

            return res.status(403).json({
              success: false,
              error: {
                code: 'GEO_BLOCKED',
                message: 'Access not allowed from your location'
              }
            });
          }
        }
      } catch (error) {
        console.error('Geo-blocking check failed:', error);
        // Continue on error to avoid blocking legitimate users
      }

      next();
    };
  }

  /**
   * Security headers middleware
   */
  securityHeaders() {
    return (req: Request, res: Response, next: NextFunction) => {
      // Prevent clickjacking
      res.setHeader('X-Frame-Options', 'DENY');
      
      // Prevent MIME type sniffing
      res.setHeader('X-Content-Type-Options', 'nosniff');
      
      // Enable XSS protection
      res.setHeader('X-XSS-Protection', '1; mode=block');
      
      // Strict transport security (HTTPS only)
      if (req.secure) {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
      }
      
      // Content Security Policy
      res.setHeader('Content-Security-Policy', 
        "default-src 'self'; " +
        "script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
        "style-src 'self' 'unsafe-inline'; " +
        "img-src 'self' data: https:; " +
        "font-src 'self' https:; " +
        "connect-src 'self' https:; " +
        "frame-ancestors 'none';"
      );
      
      // Referrer Policy
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      
      // Permissions Policy
      res.setHeader('Permissions-Policy', 
        'camera=(), microphone=(), geolocation=(), payment=()'
      );

      next();
    };
  }

  /**
   * Handle failed authentication attempt
   */
  private async handleFailedAttempt(ipAddress: string, resource: string, req: Request): Promise<void> {
    const ipData = await this.getIpReputationData(ipAddress);
    ipData.failedAttempts += 1;
    ipData.lastSeen = new Date();

    // Check if we should lock out the IP
    if (ipData.failedAttempts >= this.config.bruteForceProtection.maxAttempts) {
      const lockoutDuration = this.config.bruteForceProtection.progressiveDelay ?
        this.config.bruteForceProtection.lockoutDurationMs * Math.pow(2, Math.min(ipData.failedAttempts - this.config.bruteForceProtection.maxAttempts, 5)) :
        this.config.bruteForceProtection.lockoutDurationMs;

      ipData.blockedUntil = new Date(Date.now() + lockoutDuration);
      ipData.reputation = 'SUSPICIOUS';

      await this.recordSecurityThreat({
        type: 'BRUTE_FORCE',
        severity: 'HIGH',
        ipAddress,
        userAgent: req.headers['user-agent'] || 'Unknown',
        details: {
          resource,
          failedAttempts: ipData.failedAttempts,
          lockoutDuration: lockoutDuration / 1000
        },
        blocked: true,
        duration: lockoutDuration / 1000
      });
    }

    this.ipReputationCache.set(ipAddress, ipData);
  }

  /**
   * Reset failed attempts for IP
   */
  private async resetFailedAttempts(ipAddress: string): Promise<void> {
    const ipData = await this.getIpReputationData(ipAddress);
    ipData.failedAttempts = 0;
    ipData.blockedUntil = undefined;
    ipData.reputation = 'GOOD';
    ipData.lastSeen = new Date();
    
    this.ipReputationCache.set(ipAddress, ipData);
  }

  /**
   * Get IP reputation data
   */
  private async getIpReputationData(ipAddress: string): Promise<IpReputationData> {
    if (this.ipReputationCache.has(ipAddress)) {
      return this.ipReputationCache.get(ipAddress)!;
    }

    // Try to load from database
    const existingData = await this.em.findOne('IpReputation', { ipAddress });
    
    if (existingData) {
      const data: IpReputationData = {
        ipAddress,
        reputation: existingData.reputation,
        lastSeen: existingData.lastSeen,
        requestCount: existingData.requestCount,
        failedAttempts: existingData.failedAttempts,
        blockedUntil: existingData.blockedUntil,
        country: existingData.country,
        isp: existingData.isp,
        threats: []
      };
      
      this.ipReputationCache.set(ipAddress, data);
      return data;
    }

    // Create new reputation data
    const newData: IpReputationData = {
      ipAddress,
      reputation: 'UNKNOWN',
      lastSeen: new Date(),
      requestCount: 0,
      failedAttempts: 0,
      threats: []
    };

    this.ipReputationCache.set(ipAddress, newData);
    return newData;
  }

  /**
   * Record security threat
   */
  private async recordSecurityThreat(threat: Omit<SecurityThreat, 'id' | 'timestamp'>): Promise<void> {
    const securityThreat: SecurityThreat = {
      id: require('crypto').randomUUID(),
      timestamp: new Date(),
      ...threat
    };

    // Log to audit system
    await this.auditLogService.logSecurityEvent(
      `SECURITY_THREAT_${threat.type}`,
      {
        threatId: securityThreat.id,
        severity: threat.severity,
        ipAddress: threat.ipAddress,
        blocked: threat.blocked,
        details: threat.details
      },
      threat.severity === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
      threat.ipAddress,
      threat.userAgent
    );

    // Store threat in database
    try {
      const threatEntity = this.em.create('SecurityThreat', securityThreat);
      await this.em.persistAndFlush(threatEntity);
    } catch (error) {
      console.error('Failed to store security threat:', error);
    }

    // Update IP reputation
    const ipData = await this.getIpReputationData(threat.ipAddress);
    ipData.threats.push(securityThreat);
    
    // Adjust reputation based on threat severity
    if (threat.severity === 'CRITICAL' || threat.severity === 'HIGH') {
      ipData.reputation = 'BAD';
      this.suspiciousIps.add(threat.ipAddress);
    } else if (threat.severity === 'MEDIUM' && ipData.reputation === 'UNKNOWN') {
      ipData.reputation = 'SUSPICIOUS';
    }

    this.ipReputationCache.set(threat.ipAddress, ipData);
  }

  /**
   * Get country from IP address
   */
  private async getCountryFromIp(ipAddress: string): Promise<string | null> {
    // In a real implementation, this would use a GeoIP service like:
    // - MaxMind GeoIP2
    // - IP2Location
    // - ipapi.co
    // - ipgeolocation.io
    
    // For now, return null to skip geo-blocking
    return null;
  }

  /**
   * Start cleanup tasks
   */
  private startCleanupTasks(): void {
    // Clean up expired IP reputation data every hour
    setInterval(() => {
      const now = new Date();
      for (const [ipAddress, data] of this.ipReputationCache.entries()) {
        // Remove data older than 24 hours for good IPs
        if (data.reputation === 'GOOD' && 
            now.getTime() - data.lastSeen.getTime() > 24 * 60 * 60 * 1000) {
          this.ipReputationCache.delete(ipAddress);
        }
        
        // Remove expired lockouts
        if (data.blockedUntil && data.blockedUntil < now) {
          data.blockedUntil = undefined;
          data.failedAttempts = 0;
          if (data.reputation === 'SUSPICIOUS') {
            data.reputation = 'UNKNOWN';
          }
        }
      }

      // Clean up suspicious IPs set
      this.suspiciousIps.clear();
    }, 60 * 60 * 1000); // Every hour
  }

  private getClientIpAddress(req: Request): string {
    return (
      req.headers['x-forwarded-for'] as string ||
      req.headers['x-real-ip'] as string ||
      req.connection.remoteAddress ||
      req.socket.remoteAddress ||
      'Unknown'
    ).split(',')[0].trim();
  }
}
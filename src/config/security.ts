import https from 'https';
import fs from 'fs';
import path from 'path';

export interface SecurityConfig {
  encryption: {
    key: string;
    algorithm: string;
  };
  ssl: {
    enabled: boolean;
    keyPath?: string;
    certPath?: string;
    port: number;
  };
  cors: {
    origin: string | string[];
    credentials: boolean;
  };
  rateLimit: {
    windowMs: number;
    max: number;
    authMax: number;
    financialMax: number;
  };
  session: {
    secret: string;
    maxAge: number;
  };
}

export class SecurityConfigManager {
  private static config: SecurityConfig;

  static getConfig(): SecurityConfig {
    if (!this.config) {
      this.config = this.loadConfig();
    }
    return this.config;
  }

  private static loadConfig(): SecurityConfig {
    return {
      encryption: {
        key: process.env.ENCRYPTION_KEY || 'default-key-change-in-production',
        algorithm: 'aes-256-cbc'
      },
      ssl: {
        enabled: process.env.SSL_ENABLED === 'true',
        keyPath: process.env.SSL_KEY_PATH,
        certPath: process.env.SSL_CERT_PATH,
        port: parseInt(process.env.SSL_PORT || '443')
      },
      cors: {
        origin: process.env.CORS_ORIGIN?.split(',') || ['http://localhost:3000'],
        credentials: true
      },
      rateLimit: {
        windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
        max: parseInt(process.env.RATE_LIMIT_MAX || '100'),
        authMax: parseInt(process.env.AUTH_RATE_LIMIT_MAX || '5'),
        financialMax: parseInt(process.env.FINANCIAL_RATE_LIMIT_MAX || '50')
      },
      session: {
        secret: process.env.SESSION_SECRET || 'change-this-in-production',
        maxAge: parseInt(process.env.SESSION_MAX_AGE || '86400000') // 24 hours
      }
    };
  }

  static createHTTPSOptions(): https.ServerOptions | null {
    const config = this.getConfig();
    
    if (!config.ssl.enabled || !config.ssl.keyPath || !config.ssl.certPath) {
      return null;
    }

    try {
      const keyPath = path.resolve(config.ssl.keyPath);
      const certPath = path.resolve(config.ssl.certPath);

      if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
        console.warn('SSL certificate files not found. Running in HTTP mode.');
        return null;
      }

      return {
        key: fs.readFileSync(keyPath),
        cert: fs.readFileSync(certPath)
      };
    } catch (error) {
      console.error('Error loading SSL certificates:', error);
      return null;
    }
  }

  static validateConfig(): { isValid: boolean; errors: string[] } {
    const config = this.getConfig();
    const errors: string[] = [];

    // Validate encryption key
    if (config.encryption.key === 'default-key-change-in-production') {
      errors.push('ENCRYPTION_KEY is using default value. Set a secure key in production.');
    }

    if (config.encryption.key.length < 32) {
      errors.push('ENCRYPTION_KEY should be at least 32 characters long.');
    }

    // Validate session secret
    if (config.session.secret === 'change-this-in-production') {
      errors.push('SESSION_SECRET is using default value. Set a secure secret in production.');
    }

    // Validate SSL configuration
    if (config.ssl.enabled) {
      if (!config.ssl.keyPath || !config.ssl.certPath) {
        errors.push('SSL is enabled but SSL_KEY_PATH or SSL_CERT_PATH is not configured.');
      }
    }

    // Validate CORS configuration
    if (process.env.NODE_ENV === 'production' && config.cors.origin.includes('http://localhost:3000')) {
      errors.push('CORS_ORIGIN includes localhost in production environment.');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  static logSecurityStatus(): void {
    const config = this.getConfig();
    const validation = this.validateConfig();

    console.log('🔒 Security Configuration Status:');
    console.log(`   SSL/TLS: ${config.ssl.enabled ? '✅ Enabled' : '⚠️  Disabled'}`);
    console.log(`   Encryption: ${config.encryption.key !== 'default-key-change-in-production' ? '✅ Configured' : '⚠️  Using default key'}`);
    console.log(`   Rate Limiting: ✅ Enabled (${config.rateLimit.max} req/window)`);
    console.log(`   CORS: ✅ Configured for ${Array.isArray(config.cors.origin) ? config.cors.origin.join(', ') : config.cors.origin}`);

    if (!validation.isValid) {
      console.log('\n⚠️  Security Warnings:');
      validation.errors.forEach(error => console.log(`   - ${error}`));
    }
  }
}
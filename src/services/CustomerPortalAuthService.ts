import { EntityManager } from '@mikro-orm/core';
import { Customer } from '../models/Customer';
import { CustomerPortalAccess } from '../models/CustomerPortalAccess';
import { CustomerPortalSession } from '../models/CustomerPortalSession';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import speakeasy from 'speakeasy';
import QRCode from 'qrcode';
import { logger, LogCategory, LogLevel } from '../utils/logger';

interface LoginRequest {
  username: string;
  password: string;
  mfaCode?: string;
  ipAddress: string;
  userAgent: string;
  rememberDevice?: boolean;
}

interface LoginResult {
  success: boolean;
  message?: string;
  requiresMfa?: boolean;
  customer?: Customer;
  portalAccess?: CustomerPortalAccess;
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  sessionId?: string;
}

interface RegisterRequest {
  customerId: string;
  username: string;
  password: string;
  email: string;
}

interface RegisterResult {
  success: boolean;
  message?: string;
  portalAccess?: CustomerPortalAccess;
  verificationToken?: string;
}

interface MfaSetupResult {
  success: boolean;
  message?: string;
  secret?: string;
  qrCodeUrl?: string;
  backupCodes?: string[];
}

interface PasswordResetResult {
  success: boolean;
  message?: string;
  resetToken?: string;
}

interface SessionResult {
  success: boolean;
  message?: string;
  session?: CustomerPortalSession;
  accessToken?: string;
  expiresIn?: number;
}

export class CustomerPortalAuthService {
  private readonly JWT_SECRET: string;
  private readonly JWT_REFRESH_SECRET: string;
  private readonly JWT_EXPIRES_IN = '30m'; // 30 minutes for portal sessions
  private readonly JWT_REFRESH_EXPIRES_IN = '7d';
  private readonly SALT_ROUNDS = 12;
  private readonly MAX_FAILED_ATTEMPTS = 5;
  private readonly LOCKOUT_DURATION = 30; // minutes
  private readonly SESSION_TIMEOUT = 30; // minutes

  constructor(private em: EntityManager) {
    this.JWT_SECRET = process.env.CUSTOMER_PORTAL_JWT_SECRET || process.env.JWT_SECRET || 'portal-secret-key';
    this.JWT_REFRESH_SECRET = process.env.CUSTOMER_PORTAL_JWT_REFRESH_SECRET || process.env.JWT_REFRESH_SECRET || 'portal-refresh-secret-key';
  }

  /**
   * Customer portal login
   */
  async login(request: LoginRequest): Promise<LoginResult> {
    try {
      const portalAccess = await this.em.findOne(CustomerPortalAccess, 
        { username: request.username, isActive: true },
        { populate: ['customer', 'customer.organization'] }
      );

      if (!portalAccess) {
        // Log failed attempt for security monitoring
        logger.log(LogCategory.AUTH, LogLevel.WARN, 'Portal login attempt with invalid username', {
          username: request.username,
          ipAddress: request.ipAddress
        });
        return {
          success: false,
          message: 'Invalid credentials'
        };
      }

      // Check if account is locked
      if (portalAccess.isLocked()) {
        portalAccess.addLoginAttempt(request.ipAddress, request.userAgent, false, 'Account locked');
        await this.em.persistAndFlush(portalAccess);
        
        return {
          success: false,
          message: 'Account is temporarily locked. Please try again later.'
        };
      }

      // Verify password
      const isPasswordValid = await bcrypt.compare(request.password, portalAccess.passwordHash);
      if (!isPasswordValid) {
        portalAccess.failedLoginAttempts++;
        portalAccess.addLoginAttempt(request.ipAddress, request.userAgent, false, 'Invalid password');

        // Lock account if too many failed attempts
        if (portalAccess.failedLoginAttempts >= this.MAX_FAILED_ATTEMPTS) {
          portalAccess.lockAccount(this.LOCKOUT_DURATION);
          logger.log(LogCategory.AUTH, LogLevel.WARN, 'Portal account locked due to failed attempts', {
            username: request.username,
            customerId: portalAccess.customer.id
          });
        }

        await this.em.persistAndFlush(portalAccess);
        return {
          success: false,
          message: 'Invalid credentials'
        };
      }

      // Check if MFA is required
      if (portalAccess.mfaEnabled && !request.mfaCode) {
        return {
          success: false,
          requiresMfa: true,
          message: 'MFA code required'
        };
      }

      // Verify MFA if provided
      if (portalAccess.mfaEnabled && request.mfaCode) {
        const isMfaValid = this.verifyMfaCode(portalAccess.mfaSecret!, request.mfaCode);
        if (!isMfaValid) {
          portalAccess.failedLoginAttempts++;
          portalAccess.addLoginAttempt(request.ipAddress, request.userAgent, false, 'Invalid MFA code');
          await this.em.persistAndFlush(portalAccess);
          
          return {
            success: false,
            message: 'Invalid MFA code'
          };
        }
      }

      // Successful login - reset failed attempts and update login info
      portalAccess.failedLoginAttempts = 0;
      portalAccess.lastLogin = new Date();
      portalAccess.addLoginAttempt(request.ipAddress, request.userAgent, true);

      // Create session
      const session = await this.createSession(portalAccess, request.ipAddress, request.userAgent, request.rememberDevice);
      
      // Generate tokens
      const accessToken = this.generateAccessToken(portalAccess, session);
      
      await this.em.persistAndFlush([portalAccess, session]);

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Customer portal login successful', {
        customerId: portalAccess.customer.id,
        username: request.username,
        sessionId: session.id
      });

      return {
        success: true,
        customer: portalAccess.customer,
        portalAccess,
        accessToken,
        refreshToken: session.refreshToken,
        expiresIn: this.SESSION_TIMEOUT * 60, // in seconds
        sessionId: session.id
      };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal login service error', { error });
      return {
        success: false,
        message: 'Login failed'
      };
    }
  }

  /**
   * Register new customer portal access
   */
  async register(request: RegisterRequest): Promise<RegisterResult> {
    try {
      // Verify customer exists and has portal access enabled
      const customer = await this.em.findOne(Customer, { 
        id: request.customerId, 
        portalAccess: true 
      });

      if (!customer) {
        return {
          success: false,
          message: 'Customer not found or portal access not enabled'
        };
      }

      // Check if portal access already exists
      const existingAccess = await this.em.findOne(CustomerPortalAccess, {
        customer: customer.id
      });

      if (existingAccess) {
        return {
          success: false,
          message: 'Portal access already exists for this customer'
        };
      }

      // Check if username is already taken
      const existingUsername = await this.em.findOne(CustomerPortalAccess, {
        username: request.username
      });

      if (existingUsername) {
        return {
          success: false,
          message: 'Username already taken'
        };
      }

      // Hash password
      const passwordHash = await bcrypt.hash(request.password, this.SALT_ROUNDS);

      // Create portal access
      const portalAccess = this.em.create(CustomerPortalAccess, {
        customer,
        username: request.username,
        passwordHash,
        passwordChangedAt: new Date(),
        requirePasswordChange: false
      });

      // Generate email verification token
      const verificationToken = portalAccess.generateEmailVerificationToken();

      await this.em.persistAndFlush(portalAccess);

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Customer portal access created', {
        customerId: customer.id,
        username: request.username
      });

      return {
        success: true,
        portalAccess,
        verificationToken
      };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal registration service error', { error });
      return {
        success: false,
        message: 'Registration failed'
      };
    }
  }

  /**
   * Setup MFA for customer portal access
   */
  async setupMfa(portalAccessId: string): Promise<MfaSetupResult> {
    try {
      const portalAccess = await this.em.findOne(CustomerPortalAccess, 
        { id: portalAccessId },
        { populate: ['customer'] }
      );

      if (!portalAccess) {
        return {
          success: false,
          message: 'Portal access not found'
        };
      }

      // Generate MFA secret
      const secret = speakeasy.generateSecret({
        name: `${portalAccess.customer.contactName} (${portalAccess.customer.companyName || 'Customer Portal'})`,
        issuer: 'Invoicing System'
      });

      // Generate QR code
      const qrCodeUrl = await QRCode.toDataURL(secret.otpauth_url!);

      // Generate backup codes
      const backupCodes = this.generateBackupCodes();

      // Store MFA secret (but don't enable until verified)
      portalAccess.mfaSecret = secret.base32;
      portalAccess.mfaBackupCodes = JSON.stringify(backupCodes);

      await this.em.persistAndFlush(portalAccess);

      return {
        success: true,
        secret: secret.base32,
        qrCodeUrl,
        backupCodes
      };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'MFA setup service error', { error });
      return {
        success: false,
        message: 'MFA setup failed'
      };
    }
  }

  /**
   * Enable MFA after verification
   */
  async enableMfa(portalAccessId: string, verificationCode: string): Promise<{ success: boolean; message?: string }> {
    try {
      const portalAccess = await this.em.findOne(CustomerPortalAccess, { id: portalAccessId });

      if (!portalAccess || !portalAccess.mfaSecret) {
        return {
          success: false,
          message: 'MFA setup not found'
        };
      }

      // Verify the code
      const isValid = this.verifyMfaCode(portalAccess.mfaSecret, verificationCode);
      if (!isValid) {
        return {
          success: false,
          message: 'Invalid verification code'
        };
      }

      // Enable MFA
      portalAccess.mfaEnabled = true;
      await this.em.persistAndFlush(portalAccess);

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'MFA enabled for portal access', {
        portalAccessId,
        customerId: portalAccess.customer.id
      });

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'MFA enable service error', { error });
      return {
        success: false,
        message: 'Failed to enable MFA'
      };
    }
  }

  /**
   * Disable MFA
   */
  async disableMfa(portalAccessId: string, password: string): Promise<{ success: boolean; message?: string }> {
    try {
      const portalAccess = await this.em.findOne(CustomerPortalAccess, { id: portalAccessId });

      if (!portalAccess) {
        return {
          success: false,
          message: 'Portal access not found'
        };
      }

      // Verify password
      const isPasswordValid = await bcrypt.compare(password, portalAccess.passwordHash);
      if (!isPasswordValid) {
        return {
          success: false,
          message: 'Invalid password'
        };
      }

      // Disable MFA
      portalAccess.mfaEnabled = false;
      portalAccess.mfaSecret = undefined;
      portalAccess.mfaBackupCodes = undefined;

      await this.em.persistAndFlush(portalAccess);

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'MFA disabled for portal access', {
        portalAccessId,
        customerId: portalAccess.customer.id
      });

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'MFA disable service error', { error });
      return {
        success: false,
        message: 'Failed to disable MFA'
      };
    }
  } 
 /**
   * Forgot password - generate reset token
   */
  async forgotPassword(username: string): Promise<PasswordResetResult> {
    try {
      const portalAccess = await this.em.findOne(CustomerPortalAccess, 
        { username, isActive: true },
        { populate: ['customer'] }
      );

      if (!portalAccess) {
        // Return success to prevent username enumeration
        return { success: true };
      }

      // Generate reset token
      const resetToken = portalAccess.generatePasswordResetToken();
      await this.em.persistAndFlush(portalAccess);

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal password reset requested', {
        username,
        customerId: portalAccess.customer.id
      });

      return {
        success: true,
        resetToken
      };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal forgot password service error', { error });
      return { success: false };
    }
  }

  /**
   * Reset password using token
   */
  async resetPassword(token: string, newPassword: string): Promise<{ success: boolean; message?: string }> {
    try {
      const portalAccess = await this.em.findOne(CustomerPortalAccess, {
        passwordResetToken: token,
        isActive: true
      });

      if (!portalAccess || !portalAccess.isPasswordResetTokenValid(token)) {
        return {
          success: false,
          message: 'Invalid or expired reset token'
        };
      }

      // Hash new password
      const passwordHash = await bcrypt.hash(newPassword, this.SALT_ROUNDS);

      // Update password and clear reset token
      portalAccess.passwordHash = passwordHash;
      portalAccess.passwordChangedAt = new Date();
      portalAccess.clearPasswordResetToken();
      portalAccess.failedLoginAttempts = 0;
      portalAccess.unlockAccount();

      // Invalidate all existing sessions
      await this.invalidateAllSessions(portalAccess.id);

      await this.em.persistAndFlush(portalAccess);

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal password reset completed', {
        portalAccessId: portalAccess.id,
        customerId: portalAccess.customer.id
      });

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal reset password service error', { error });
      return {
        success: false,
        message: 'Password reset failed'
      };
    }
  }

  /**
   * Change password (authenticated user)
   */
  async changePassword(portalAccessId: string, currentPassword: string, newPassword: string): Promise<{ success: boolean; message?: string }> {
    try {
      const portalAccess = await this.em.findOne(CustomerPortalAccess, { id: portalAccessId });

      if (!portalAccess) {
        return {
          success: false,
          message: 'Portal access not found'
        };
      }

      // Verify current password
      const isCurrentPasswordValid = await bcrypt.compare(currentPassword, portalAccess.passwordHash);
      if (!isCurrentPasswordValid) {
        return {
          success: false,
          message: 'Current password is incorrect'
        };
      }

      // Hash new password
      const passwordHash = await bcrypt.hash(newPassword, this.SALT_ROUNDS);

      // Update password
      portalAccess.passwordHash = passwordHash;
      portalAccess.passwordChangedAt = new Date();
      portalAccess.requirePasswordChange = false;

      await this.em.persistAndFlush(portalAccess);

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal password changed', {
        portalAccessId,
        customerId: portalAccess.customer.id
      });

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal change password service error', { error });
      return {
        success: false,
        message: 'Password change failed'
      };
    }
  }

  /**
   * Refresh session token
   */
  async refreshSession(refreshToken: string): Promise<SessionResult> {
    try {
      const session = await this.em.findOne(CustomerPortalSession, 
        { refreshToken, isActive: true },
        { populate: ['customerPortalAccess', 'customerPortalAccess.customer'] }
      );

      if (!session || session.isRefreshExpired()) {
        return {
          success: false,
          message: 'Invalid or expired refresh token'
        };
      }

      // Generate new access token
      const accessToken = this.generateAccessToken(session.customerPortalAccess, session);

      // Extend session if needed
      session.extendSession(this.SESSION_TIMEOUT);
      await this.em.persistAndFlush(session);

      return {
        success: true,
        session,
        accessToken,
        expiresIn: this.SESSION_TIMEOUT * 60
      };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal refresh session service error', { error });
      return {
        success: false,
        message: 'Session refresh failed'
      };
    }
  }

  /**
   * Logout - invalidate session
   */
  async logout(sessionId: string): Promise<{ success: boolean }> {
    try {
      const session = await this.em.findOne(CustomerPortalSession, { id: sessionId });

      if (session) {
        session.invalidate();
        await this.em.persistAndFlush(session);

        logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal session logged out', {
          sessionId,
          portalAccessId: session.customerPortalAccess.id
        });
      }

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal logout service error', { error });
      return { success: false };
    }
  }

  /**
   * Verify email using verification token
   */
  async verifyEmail(token: string): Promise<{ success: boolean; message?: string }> {
    try {
      const portalAccess = await this.em.findOne(CustomerPortalAccess, {
        emailVerificationToken: token
      });

      if (!portalAccess || !portalAccess.isEmailVerificationTokenValid(token)) {
        return {
          success: false,
          message: 'Invalid verification token'
        };
      }

      portalAccess.markEmailAsVerified();
      await this.em.persistAndFlush(portalAccess);

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal email verified', {
        portalAccessId: portalAccess.id,
        customerId: portalAccess.customer.id
      });

      return { success: true };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal email verification service error', { error });
      return {
        success: false,
        message: 'Email verification failed'
      };
    }
  }

  /**
   * Get current user from session token
   */
  async getCurrentUser(sessionToken: string): Promise<{ success: boolean; portalAccess?: CustomerPortalAccess; customer?: Customer; message?: string }> {
    try {
      const session = await this.em.findOne(CustomerPortalSession, 
        { sessionToken, isActive: true },
        { populate: ['customerPortalAccess', 'customerPortalAccess.customer'] }
      );

      if (!session || session.isExpired()) {
        return {
          success: false,
          message: 'Invalid or expired session'
        };
      }

      // Update last activity
      session.updateActivity();
      await this.em.persistAndFlush(session);

      return {
        success: true,
        portalAccess: session.customerPortalAccess,
        customer: session.customerPortalAccess.customer
      };

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal get current user service error', { error });
      return {
        success: false,
        message: 'Failed to get current user'
      };
    }
  }

  /**
   * Private helper methods
   */

  private async createSession(
    portalAccess: CustomerPortalAccess, 
    ipAddress: string, 
    userAgent: string, 
    rememberDevice: boolean = false
  ): Promise<CustomerPortalSession> {
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const refreshToken = crypto.randomBytes(32).toString('hex');
    
    const sessionTimeout = portalAccess.securitySettings?.sessionTimeout || this.SESSION_TIMEOUT;
    const expiresAt = new Date(Date.now() + sessionTimeout * 60 * 1000);
    const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    const session = this.em.create(CustomerPortalSession, {
      customerPortalAccess: portalAccess,
      sessionToken,
      refreshToken,
      ipAddress,
      userAgent,
      expiresAt,
      refreshExpiresAt,
      lastActivityAt: new Date(),
      deviceInfo: this.parseUserAgent(userAgent),
      securityFlags: {
        isTrustedDevice: rememberDevice,
        requiresMfaVerification: portalAccess.mfaEnabled,
        hasElevatedPermissions: false
      }
    });

    return session;
  }

  private generateAccessToken(portalAccess: CustomerPortalAccess, session: CustomerPortalSession): string {
    return jwt.sign(
      {
        sub: portalAccess.id,
        customer: portalAccess.customer.id,
        org: portalAccess.customer.organization.id,
        session: session.id,
        type: 'customer_portal',
        mfa_verified: portalAccess.mfaEnabled
      },
      this.JWT_SECRET,
      { expiresIn: this.JWT_EXPIRES_IN }
    );
  }

  private verifyMfaCode(secret: string, code: string): boolean {
    return speakeasy.totp.verify({
      secret,
      encoding: 'base32',
      token: code,
      window: 2 // Allow 2 time steps of variance
    });
  }

  private generateBackupCodes(): string[] {
    const codes: string[] = [];
    for (let i = 0; i < 10; i++) {
      codes.push(crypto.randomBytes(4).toString('hex').toUpperCase());
    }
    return codes;
  }

  private parseUserAgent(userAgent: string): any {
    // Simple user agent parsing - in production, use a library like 'ua-parser-js'
    const isMobile = /Mobile|Android|iPhone|iPad/.test(userAgent);
    const browser = userAgent.includes('Chrome') ? 'Chrome' : 
                   userAgent.includes('Firefox') ? 'Firefox' : 
                   userAgent.includes('Safari') ? 'Safari' : 'Unknown';
    const os = userAgent.includes('Windows') ? 'Windows' :
               userAgent.includes('Mac') ? 'macOS' :
               userAgent.includes('Linux') ? 'Linux' : 'Unknown';

    return {
      browser,
      os,
      device: isMobile ? 'Mobile' : 'Desktop',
      isMobile
    };
  }

  private async invalidateAllSessions(portalAccessId: string): Promise<void> {
    const sessions = await this.em.find(CustomerPortalSession, {
      customerPortalAccess: portalAccessId,
      isActive: true
    });

    sessions.forEach(session => session.invalidate());
    await this.em.persistAndFlush(sessions);
  }
}
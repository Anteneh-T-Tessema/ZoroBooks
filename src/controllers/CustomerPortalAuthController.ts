import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { CustomerPortalAuthService } from '../services/CustomerPortalAuthService';
import { validationResult } from 'express-validator';
import { logger, LogCategory, LogLevel } from '../utils/logger';

export class CustomerPortalAuthController {
  private authService: CustomerPortalAuthService;

  constructor(private em: EntityManager) {
    this.authService = new CustomerPortalAuthService(em);
  }

  /**
   * Customer portal login
   * POST /api/portal/auth/login
   */
  async login(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { username, password, mfaCode, rememberDevice } = req.body;
      const ipAddress = req.ip || req.connection.remoteAddress || 'unknown';
      const userAgent = req.get('User-Agent') || 'unknown';

      const result = await this.authService.login({
        username,
        password,
        mfaCode,
        ipAddress,
        userAgent,
        rememberDevice
      });

      if (!result.success) {
        const statusCode = result.requiresMfa ? 200 : 401;
        res.status(statusCode).json({
          success: false,
          message: result.message,
          requiresMfa: result.requiresMfa
        });
        return;
      }

      // Set secure HTTP-only cookie for refresh token
      res.cookie('portalRefreshToken', result.refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
        path: '/api/portal'
      });

      res.json({
        success: true,
        data: {
          customer: {
            id: result.customer!.id,
            customerNumber: result.customer!.customerNumber,
            companyName: result.customer!.companyName,
            contactName: result.customer!.contactName,
            email: result.customer!.email
          },
          accessToken: result.accessToken,
          expiresIn: result.expiresIn,
          sessionId: result.sessionId
        }
      });

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Customer portal login successful', {
        customerId: result.customer!.id,
        username: username,
        ipAddress
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal login controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Customer portal registration
   * POST /api/portal/auth/register
   */
  async register(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { customerId, username, password, email } = req.body;

      const result = await this.authService.register({
        customerId,
        username,
        password,
        email
      });

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.message
        });
        return;
      }

      res.status(201).json({
        success: true,
        data: {
          message: 'Portal access created successfully. Please check your email for verification.',
          username: result.portalAccess!.username,
          verificationRequired: !!result.verificationToken
        }
      });

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Customer portal registration successful', {
        customerId,
        username
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal registration controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Customer portal logout
   * POST /api/portal/auth/logout
   */
  async logout(req: Request, res: Response): Promise<void> {
    try {
      const sessionId = req.body.sessionId || req.headers['x-session-id'];
      
      if (sessionId) {
        await this.authService.logout(sessionId);
      }

      res.clearCookie('portalRefreshToken', { path: '/api/portal' });
      
      res.json({
        success: true,
        message: 'Logged out successfully'
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal logout controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Refresh portal session
   * POST /api/portal/auth/refresh
   */
  async refreshToken(req: Request, res: Response): Promise<void> {
    try {
      const refreshToken = req.cookies.portalRefreshToken;
      
      if (!refreshToken) {
        res.status(401).json({
          success: false,
          message: 'Refresh token not provided'
        });
        return;
      }

      const result = await this.authService.refreshSession(refreshToken);

      if (!result.success) {
        res.clearCookie('portalRefreshToken', { path: '/api/portal' });
        res.status(401).json({
          success: false,
          message: result.message
        });
        return;
      }

      res.json({
        success: true,
        data: {
          accessToken: result.accessToken,
          expiresIn: result.expiresIn
        }
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal token refresh controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Forgot password
   * POST /api/portal/auth/forgot-password
   */
  async forgotPassword(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { username } = req.body;
      const result = await this.authService.forgotPassword(username);

      // Always return success to prevent username enumeration
      res.json({
        success: true,
        message: 'If an account with that username exists, a password reset link has been sent to the associated email.'
      });

      if (result.success && result.resetToken) {
        logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal password reset requested', {
          username
        });
      }

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal forgot password controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Reset password
   * POST /api/portal/auth/reset-password
   */
  async resetPassword(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { token, password } = req.body;
      const result = await this.authService.resetPassword(token, password);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.message
        });
        return;
      }

      res.json({
        success: true,
        message: 'Password reset successfully'
      });

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal password reset completed', {
        token: token.substring(0, 8) + '...' // Log partial token for tracking
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal reset password controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Change password (authenticated)
   * PUT /api/portal/auth/change-password
   */
  async changePassword(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { currentPassword, newPassword } = req.body;
      const portalAccessId = (req as any).portalAccess?.id;

      if (!portalAccessId) {
        res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
        return;
      }

      const result = await this.authService.changePassword(portalAccessId, currentPassword, newPassword);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.message
        });
        return;
      }

      res.json({
        success: true,
        message: 'Password changed successfully'
      });

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal password changed', {
        portalAccessId
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal change password controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Setup MFA
   * POST /api/portal/auth/setup-mfa
   */
  async setupMfa(req: Request, res: Response): Promise<void> {
    try {
      const portalAccessId = (req as any).portalAccess?.id;

      if (!portalAccessId) {
        res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
        return;
      }

      const result = await this.authService.setupMfa(portalAccessId);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.message
        });
        return;
      }

      res.json({
        success: true,
        data: {
          secret: result.secret,
          qrCodeUrl: result.qrCodeUrl,
          backupCodes: result.backupCodes
        }
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal MFA setup controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Enable MFA
   * POST /api/portal/auth/enable-mfa
   */
  async enableMfa(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { verificationCode } = req.body;
      const portalAccessId = (req as any).portalAccess?.id;

      if (!portalAccessId) {
        res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
        return;
      }

      const result = await this.authService.enableMfa(portalAccessId, verificationCode);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.message
        });
        return;
      }

      res.json({
        success: true,
        message: 'MFA enabled successfully'
      });

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal MFA enabled', {
        portalAccessId
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal enable MFA controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Disable MFA
   * POST /api/portal/auth/disable-mfa
   */
  async disableMfa(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const { password } = req.body;
      const portalAccessId = (req as any).portalAccess?.id;

      if (!portalAccessId) {
        res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
        return;
      }

      const result = await this.authService.disableMfa(portalAccessId, password);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.message
        });
        return;
      }

      res.json({
        success: true,
        message: 'MFA disabled successfully'
      });

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal MFA disabled', {
        portalAccessId
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal disable MFA controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Verify email
   * GET /api/portal/auth/verify-email/:token
   */
  async verifyEmail(req: Request, res: Response): Promise<void> {
    try {
      const { token } = req.params;
      const result = await this.authService.verifyEmail(token);

      if (!result.success) {
        res.status(400).json({
          success: false,
          message: result.message
        });
        return;
      }

      res.json({
        success: true,
        message: 'Email verified successfully'
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal email verification controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Get current user profile
   * GET /api/portal/auth/profile
   */
  async getProfile(req: Request, res: Response): Promise<void> {
    try {
      const portalAccess = (req as any).portalAccess;
      const customer = (req as any).customer;

      if (!portalAccess || !customer) {
        res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
        return;
      }

      res.json({
        success: true,
        data: {
          customer: {
            id: customer.id,
            customerNumber: customer.customerNumber,
            companyName: customer.companyName,
            contactName: customer.contactName,
            email: customer.email,
            phone: customer.phone,
            billingAddress: customer.billingAddress,
            paymentTerms: customer.paymentTerms,
            currency: customer.currency
          },
          portalAccess: {
            id: portalAccess.id,
            username: portalAccess.username,
            mfaEnabled: portalAccess.mfaEnabled,
            lastLogin: portalAccess.lastLogin,
            emailVerified: !!portalAccess.emailVerifiedAt,
            securitySettings: portalAccess.securitySettings
          }
        }
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal get profile controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }

  /**
   * Update profile settings
   * PUT /api/portal/auth/profile
   */
  async updateProfile(req: Request, res: Response): Promise<void> {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({
          success: false,
          message: 'Validation failed',
          errors: errors.array()
        });
        return;
      }

      const portalAccess = (req as any).portalAccess;
      const { securitySettings } = req.body;

      if (!portalAccess) {
        res.status(401).json({
          success: false,
          message: 'Authentication required'
        });
        return;
      }

      // Update security settings
      if (securitySettings) {
        portalAccess.securitySettings = {
          ...portalAccess.securitySettings,
          ...securitySettings
        };
      }

      await this.em.persistAndFlush(portalAccess);

      res.json({
        success: true,
        message: 'Profile updated successfully'
      });

      logger.log(LogCategory.AUTH, LogLevel.INFO, 'Portal profile updated', {
        portalAccessId: portalAccess.id
      });

    } catch (error) {
      logger.log(LogCategory.AUTH, LogLevel.ERROR, 'Portal update profile controller error', { error });
      res.status(500).json({
        success: false,
        message: 'Internal server error'
      });
    }
  }
}
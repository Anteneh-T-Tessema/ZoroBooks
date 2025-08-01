import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { CustomerPortalAuthController } from '../controllers/CustomerPortalAuthController';
import { body, param, validationResult } from 'express-validator';
import { 
  authenticatePortalToken, 
  requireMfaVerification, 
  checkPasswordChangeRequired,
  portalRateLimit,
  portalSecurityHeaders,
  logPortalAccess
} from '../middleware/customerPortalAuth';

export function createCustomerPortalAuthRoutes(em: EntityManager): Router {
  const router = Router();
  const authController = new CustomerPortalAuthController(em);

  // Apply security middleware to all portal routes
  router.use(portalSecurityHeaders);
  router.use(logPortalAccess);

  // Validation middleware
  const validateLogin = [
    body('username')
      .isLength({ min: 3, max: 50 })
      .trim()
      .withMessage('Username must be between 3 and 50 characters'),
    body('password')
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters'),
    body('mfaCode')
      .optional()
      .isLength({ min: 6, max: 6 })
      .isNumeric()
      .withMessage('MFA code must be 6 digits'),
    body('rememberDevice')
      .optional()
      .isBoolean()
      .withMessage('Remember device must be a boolean')
  ];

  const validateRegister = [
    body('customerId')
      .isUUID()
      .withMessage('Customer ID must be a valid UUID'),
    body('username')
      .isLength({ min: 3, max: 50 })
      .trim()
      .matches(/^[a-zA-Z0-9._-]+$/)
      .withMessage('Username must be 3-50 characters and contain only letters, numbers, dots, underscores, and hyphens'),
    body('password')
      .isLength({ min: 8 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
      .withMessage('Password must be at least 8 characters with uppercase, lowercase, number, and special character'),
    body('email')
      .isEmail()
      .normalizeEmail()
      .withMessage('Valid email is required')
  ];

  const validateForgotPassword = [
    body('username')
      .isLength({ min: 3, max: 50 })
      .trim()
      .withMessage('Username is required')
  ];

  const validateResetPassword = [
    body('token')
      .isLength({ min: 1 })
      .withMessage('Reset token is required'),
    body('password')
      .isLength({ min: 8 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
      .withMessage('Password must be at least 8 characters with uppercase, lowercase, number, and special character')
  ];

  const validateChangePassword = [
    body('currentPassword')
      .isLength({ min: 1 })
      .withMessage('Current password is required'),
    body('newPassword')
      .isLength({ min: 8 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
      .withMessage('New password must be at least 8 characters with uppercase, lowercase, number, and special character')
  ];

  const validateMfaCode = [
    body('verificationCode')
      .isLength({ min: 6, max: 6 })
      .isNumeric()
      .withMessage('Verification code must be 6 digits')
  ];

  const validateDisableMfa = [
    body('password')
      .isLength({ min: 1 })
      .withMessage('Password is required to disable MFA')
  ];

  const validateProfileUpdate = [
    body('securitySettings.sessionTimeout')
      .optional()
      .isInt({ min: 5, max: 480 })
      .withMessage('Session timeout must be between 5 and 480 minutes'),
    body('securitySettings.requireMfaForSensitiveActions')
      .optional()
      .isBoolean()
      .withMessage('MFA requirement setting must be a boolean'),
    body('securitySettings.notificationPreferences.loginNotifications')
      .optional()
      .isBoolean()
      .withMessage('Login notification preference must be a boolean'),
    body('securitySettings.notificationPreferences.securityAlerts')
      .optional()
      .isBoolean()
      .withMessage('Security alert preference must be a boolean'),
    body('securitySettings.notificationPreferences.passwordChanges')
      .optional()
      .isBoolean()
      .withMessage('Password change notification preference must be a boolean')
  ];

  // Public routes (no authentication required)
  router.post('/login', 
    portalRateLimit(em),
    validateLogin, 
    (req: Request, res: Response) => authController.login(req, res)
  );

  router.post('/register', 
    portalRateLimit(em),
    validateRegister, 
    (req: Request, res: Response) => authController.register(req, res)
  );

  router.post('/forgot-password', 
    portalRateLimit(em),
    validateForgotPassword, 
    (req: Request, res: Response) => authController.forgotPassword(req, res)
  );

  router.post('/reset-password', 
    portalRateLimit(em),
    validateResetPassword, 
    (req: Request, res: Response) => authController.resetPassword(req, res)
  );

  router.get('/verify-email/:token', 
    param('token').isLength({ min: 1 }).withMessage('Verification token is required'),
    (req: Request, res: Response) => authController.verifyEmail(req, res)
  );

  // Semi-authenticated routes (refresh token required)
  router.post('/refresh', 
    (req: Request, res: Response) => authController.refreshToken(req, res)
  );

  // Authenticated routes (access token required)
  router.use(authenticatePortalToken(em));

  router.post('/logout', 
    (req: Request, res: Response) => authController.logout(req, res)
  );

  // Routes that check for required password change
  router.use(checkPasswordChangeRequired);

  router.put('/change-password', 
    validateChangePassword, 
    (req: Request, res: Response) => authController.changePassword(req, res)
  );

  router.get('/profile', 
    (req: Request, res: Response) => authController.getProfile(req, res)
  );

  router.put('/profile', 
    validateProfileUpdate, 
    (req: Request, res: Response) => authController.updateProfile(req, res)
  );

  // MFA routes
  router.post('/setup-mfa', 
    (req: Request, res: Response) => authController.setupMfa(req, res)
  );

  router.post('/enable-mfa', 
    validateMfaCode, 
    (req: Request, res: Response) => authController.enableMfa(req, res)
  );

  router.post('/disable-mfa', 
    validateDisableMfa, 
    requireMfaVerification(em),
    (req: Request, res: Response) => authController.disableMfa(req, res)
  );

  // Health check endpoint for portal authentication
  router.get('/health', (req: Request, res: Response) => {
    res.json({
      success: true,
      service: 'Customer Portal Authentication',
      timestamp: new Date().toISOString(),
      authenticated: !!req.portalAccess
    });
  });

  return router;
}
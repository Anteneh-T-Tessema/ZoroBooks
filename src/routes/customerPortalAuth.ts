import { Router, Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { 
  CustomerPortalAuthController,
  validateLogin,
  validateRegister,
  validateForgotPassword,
  validateResetPassword,
  validateChangePassword,
  validateMFAToken,
  validateMFADisable
} from '../controllers/CustomerPortalAuthController';
import { createCustomerPortalAuthMiddleware } from '../middleware/customerPortalAuth';

export function createCustomerPortalAuthRoutes(em: EntityManager): Router {
  const router = Router();
  const authController = new CustomerPortalAuthController(em);
  const authMiddleware = createCustomerPortalAuthMiddleware(em);

  // Public routes (no authentication required)
  
  /**
   * @swagger
   * /api/portal/auth/login:
   *   post:
   *     summary: Customer login
   *     tags: [Customer Portal Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - email
   *               - password
   *               - organizationId
   *             properties:
   *               email:
   *                 type: string
   *                 format: email
   *               password:
   *                 type: string
   *               organizationId:
   *                 type: string
   *                 format: uuid
   *               mfaToken:
   *                 type: string
   *                 description: Required if MFA is enabled
   *     responses:
   *       200:
   *         description: Login successful
   *       401:
   *         description: Invalid credentials
   *       423:
   *         description: Account locked
   */
  router.post(
    '/login',
    authMiddleware.rateLimitAuth(),
    validateLogin,
    (req: Request, res: Response) => authController.login(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/register:
   *   post:
   *     summary: Customer registration
   *     tags: [Customer Portal Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - email
   *               - password
   *               - organizationId
   *             properties:
   *               email:
   *                 type: string
   *                 format: email
   *               password:
   *                 type: string
   *                 minLength: 8
   *               organizationId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       201:
   *         description: Registration successful
   *       400:
   *         description: Validation error or customer already exists
   */
  router.post(
    '/register',
    authMiddleware.rateLimitAuth(),
    validateRegister,
    (req: Request, res: Response) => authController.register(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/refresh:
   *   post:
   *     summary: Refresh access token
   *     tags: [Customer Portal Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - refreshToken
   *             properties:
   *               refreshToken:
   *                 type: string
   *     responses:
   *       200:
   *         description: Token refreshed successfully
   *       401:
   *         description: Invalid refresh token
   */
  router.post(
    '/refresh',
    (req: Request, res: Response) => authController.refreshToken(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/forgot-password:
   *   post:
   *     summary: Request password reset
   *     tags: [Customer Portal Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - email
   *               - organizationId
   *             properties:
   *               email:
   *                 type: string
   *                 format: email
   *               organizationId:
   *                 type: string
   *                 format: uuid
   *     responses:
   *       200:
   *         description: Password reset email sent (if account exists)
   */
  router.post(
    '/forgot-password',
    authMiddleware.rateLimitAuth(),
    validateForgotPassword,
    (req: Request, res: Response) => authController.forgotPassword(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/reset-password:
   *   post:
   *     summary: Reset password with token
   *     tags: [Customer Portal Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - token
   *               - newPassword
   *             properties:
   *               token:
   *                 type: string
   *               newPassword:
   *                 type: string
   *                 minLength: 8
   *     responses:
   *       200:
   *         description: Password reset successful
   *       400:
   *         description: Invalid or expired token
   */
  router.post(
    '/reset-password',
    validateResetPassword,
    (req: Request, res: Response) => authController.resetPassword(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/verify-email:
   *   post:
   *     summary: Verify email address
   *     tags: [Customer Portal Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - token
   *             properties:
   *               token:
   *                 type: string
   *     responses:
   *       200:
   *         description: Email verified successfully
   *       400:
   *         description: Invalid verification token
   */
  router.post(
    '/verify-email',
    (req: Request, res: Response) => authController.verifyEmail(req, res)
  );

  // Protected routes (authentication required)

  /**
   * @swagger
   * /api/portal/auth/logout:
   *   post:
   *     summary: Customer logout
   *     tags: [Customer Portal Auth]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Logout successful
   */
  router.post(
    '/logout',
    authMiddleware.authenticate,
    (req: Request, res: Response) => authController.logout(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/change-password:
   *   post:
   *     summary: Change password (authenticated)
   *     tags: [Customer Portal Auth]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - currentPassword
   *               - newPassword
   *             properties:
   *               currentPassword:
   *                 type: string
   *               newPassword:
   *                 type: string
   *                 minLength: 8
   *     responses:
   *       200:
   *         description: Password changed successfully
   *       400:
   *         description: Invalid current password or validation error
   *       401:
   *         description: Authentication required
   */
  router.post(
    '/change-password',
    authMiddleware.authenticate,
    validateChangePassword,
    (req: Request, res: Response) => authController.changePassword(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/me:
   *   get:
   *     summary: Get current session info
   *     tags: [Customer Portal Auth]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: Session info retrieved successfully
   *       401:
   *         description: Authentication required
   */
  router.get(
    '/me',
    authMiddleware.authenticate,
    (req: Request, res: Response) => authController.getSessionInfo(req, res)
  );

  // MFA routes

  /**
   * @swagger
   * /api/portal/auth/mfa/setup:
   *   post:
   *     summary: Setup MFA
   *     tags: [Customer Portal Auth - MFA]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: MFA setup initiated
   *       401:
   *         description: Authentication required
   */
  router.post(
    '/mfa/setup',
    authMiddleware.authenticate,
    (req: Request, res: Response) => authController.setupMFA(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/mfa/enable:
   *   post:
   *     summary: Enable MFA
   *     tags: [Customer Portal Auth - MFA]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - token
   *             properties:
   *               token:
   *                 type: string
   *                 description: 6-digit MFA token from authenticator app
   *     responses:
   *       200:
   *         description: MFA enabled successfully
   *       400:
   *         description: Invalid MFA token
   *       401:
   *         description: Authentication required
   */
  router.post(
    '/mfa/enable',
    authMiddleware.authenticate,
    validateMFAToken,
    (req: Request, res: Response) => authController.enableMFA(req, res)
  );

  /**
   * @swagger
   * /api/portal/auth/mfa/disable:
   *   post:
   *     summary: Disable MFA
   *     tags: [Customer Portal Auth - MFA]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required:
   *               - password
   *             properties:
   *               password:
   *                 type: string
   *     responses:
   *       200:
   *         description: MFA disabled successfully
   *       400:
   *         description: Invalid password
   *       401:
   *         description: Authentication required
   */
  router.post(
    '/mfa/disable',
    authMiddleware.authenticate,
    validateMFADisable,
    (req: Request, res: Response) => authController.disableMFA(req, res)
  );

  return router;
}
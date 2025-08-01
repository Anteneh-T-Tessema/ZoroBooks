import { Router } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { AuthController } from '../controllers/AuthController';
import { AuthMiddleware } from '../middleware/auth';
import { authRateLimiter } from '../middleware/security';

/**
 * @swagger
 * /auth/login:
 *   post:
 *     tags: [Authentication]
 *     summary: User login
 *     description: Authenticate user with email and password to receive JWT token
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 *           examples:
 *             validLogin:
 *               summary: Valid login credentials
 *               value:
 *                 email: user@example.com
 *                 password: securePassword123
 *     responses:
 *       200:
 *         description: Login successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LoginResponse'
 *             examples:
 *               successfulLogin:
 *                 summary: Successful login response
 *                 value:
 *                   success: true
 *                   token: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
 *                   user:
 *                     id: 123e4567-e89b-12d3-a456-426614174000
 *                     email: user@example.com
 *                     role: admin
 *                   expiresIn: 24h
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         description: Invalid credentials
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               invalidCredentials:
 *                 summary: Invalid login credentials
 *                 value:
 *                   error:
 *                     code: INVALID_CREDENTIALS
 *                     message: Invalid email or password
 *                     timestamp: "2024-01-15T10:30:00Z"
 *       429:
 *         $ref: '#/components/responses/TooManyRequests'
 *       500:
 *         $ref: '#/components/responses/InternalServerError'
 * 
 * /auth/register:
 *   post:
 *     tags: [Authentication]
 *     summary: User registration
 *     description: Register a new user and organization
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/RegisterRequest'
 *           examples:
 *             newUser:
 *               summary: New user registration
 *               value:
 *                 email: newuser@example.com
 *                 password: securePassword123
 *                 organizationName: Acme Corporation
 *                 role: admin
 *     responses:
 *       201:
 *         description: Registration successful
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LoginResponse'
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       409:
 *         description: User already exists
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *             examples:
 *               userExists:
 *                 summary: User already exists
 *                 value:
 *                   error:
 *                     code: USER_EXISTS
 *                     message: User with this email already exists
 *                     timestamp: "2024-01-15T10:30:00Z"
 *       429:
 *         $ref: '#/components/responses/TooManyRequests'
 *       500:
 *         $ref: '#/components/responses/InternalServerError'
 * 
 * /auth/refresh:
 *   post:
 *     tags: [Authentication]
 *     summary: Refresh JWT token
 *     description: Refresh an expired or expiring JWT token
 *     security: []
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
 *                 description: Valid refresh token
 *                 example: refresh_token_123456789
 *     responses:
 *       200:
 *         description: Token refreshed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 token:
 *                   type: string
 *                   description: New JWT token
 *                   example: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
 *                 expiresIn:
 *                   type: string
 *                   example: 24h
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         description: Invalid refresh token
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         $ref: '#/components/responses/InternalServerError'
 * 
 * /auth/profile:
 *   get:
 *     tags: [Authentication]
 *     summary: Get user profile
 *     description: Retrieve the authenticated user's profile information
 *     responses:
 *       200:
 *         description: User profile retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 user:
 *                   $ref: '#/components/schemas/User'
 *             examples:
 *               userProfile:
 *                 summary: User profile response
 *                 value:
 *                   user:
 *                     id: 123e4567-e89b-12d3-a456-426614174000
 *                     email: user@example.com
 *                     role: admin
 *                     organization:
 *                       id: 123e4567-e89b-12d3-a456-426614174000
 *                       name: Acme Corporation
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       500:
 *         $ref: '#/components/responses/InternalServerError'
 * 
 * /auth/change-password:
 *   post:
 *     tags: [Authentication]
 *     summary: Change user password
 *     description: Change the authenticated user's password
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
 *                 description: Current password
 *                 example: oldPassword123
 *               newPassword:
 *                 type: string
 *                 minLength: 8
 *                 description: New password
 *                 example: newSecurePassword456
 *     responses:
 *       200:
 *         description: Password changed successfully
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/SuccessResponse'
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       500:
 *         $ref: '#/components/responses/InternalServerError'
 * 
 * /auth/update-role:
 *   post:
 *     tags: [Authentication]
 *     summary: Update user role (Admin only)
 *     description: Update a user's role within the organization (requires admin privileges)
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - role
 *             properties:
 *               userId:
 *                 type: string
 *                 format: uuid
 *                 description: ID of the user to update
 *                 example: 123e4567-e89b-12d3-a456-426614174000
 *               role:
 *                 type: string
 *                 enum: [admin, accountant, user]
 *                 description: New role for the user
 *                 example: accountant
 *     responses:
 *       200:
 *         description: User role updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 user:
 *                   $ref: '#/components/schemas/User'
 *       400:
 *         $ref: '#/components/responses/BadRequest'
 *       401:
 *         $ref: '#/components/responses/Unauthorized'
 *       403:
 *         $ref: '#/components/responses/Forbidden'
 *       404:
 *         $ref: '#/components/responses/NotFound'
 *       500:
 *         $ref: '#/components/responses/InternalServerError'
 */

export function createAuthRoutes(em: EntityManager): Router {
  const router = Router();
  const authController = new AuthController(em);

  // Apply rate limiting to auth routes
  router.use(authRateLimiter);

  // Public routes (no authentication required)
  router.post('/login', AuthController.loginValidation, authController.login);
  router.post('/register', AuthController.registerValidation, authController.register);
  router.post('/refresh', authController.refreshToken);

  // Protected routes (authentication required)
  router.use(AuthMiddleware.authenticate);
  
  router.get('/profile', authController.getProfile);
  router.post('/change-password', AuthController.changePasswordValidation, authController.changePassword);
  
  // Admin only routes
  router.post('/update-role', AuthMiddleware.authorize(['admin']), authController.updateUserRole);

  return router;
}
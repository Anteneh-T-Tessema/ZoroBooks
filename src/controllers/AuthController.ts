import { Request, Response } from 'express';
import { EntityManager } from '@mikro-orm/core';
import { AuthService, LoginRequest, RegisterRequest } from '../services/AuthService';
const { body, validationResult } = require('express-validator');

export class AuthController {
  constructor(private em: EntityManager) {}

  /**
   * Validation rules for login
   */
  static loginValidation = [
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 1 }).withMessage('Password is required')
  ];

  /**
   * Validation rules for registration
   */
  static registerValidation = [
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
    body('organizationName').isLength({ min: 1 }).withMessage('Organization name is required'),
    body('role').optional().isIn(['admin', 'accountant', 'user']).withMessage('Invalid role')
  ];

  /**
   * Validation rules for password change
   */
  static changePasswordValidation = [
    body('currentPassword').isLength({ min: 1 }).withMessage('Current password is required'),
    body('newPassword').isLength({ min: 8 }).withMessage('New password must be at least 8 characters')
  ];

  /**
   * Login user
   */
  login = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      const authService = new AuthService(this.em.fork());
      const loginData: LoginRequest = req.body;
      
      const result = await authService.login(loginData);
      
      res.json(result);
    } catch (error) {
      res.status(401).json({ 
        error: error instanceof Error ? error.message : 'Login failed' 
      });
    }
  };

  /**
   * Register new user and organization
   */
  register = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      const authService = new AuthService(this.em.fork());
      const registerData: RegisterRequest = req.body;
      
      const result = await authService.register(registerData);
      
      res.status(201).json(result);
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Registration failed' 
      });
    }
  };

  /**
   * Refresh JWT token
   */
  refreshToken = async (req: Request, res: Response): Promise<void> => {
    try {
      const { token } = req.body;
      
      if (!token) {
        res.status(400).json({ error: 'Token is required' });
        return;
      }

      const authService = new AuthService(this.em.fork());
      const result = await authService.refreshToken(token);
      
      res.json(result);
    } catch (error) {
      res.status(401).json({ 
        error: error instanceof Error ? error.message : 'Token refresh failed' 
      });
    }
  };

  /**
   * Get user profile
   */
  getProfile = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const authService = new AuthService(this.em.fork());
      const profile = await authService.getUserProfile(req.user.id);
      
      res.json(profile);
    } catch (error) {
      res.status(404).json({ 
        error: error instanceof Error ? error.message : 'Profile not found' 
      });
    }
  };

  /**
   * Change user password
   */
  changePassword = async (req: Request, res: Response): Promise<void> => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        res.status(400).json({ error: 'Validation failed', details: errors.array() });
        return;
      }

      if (!req.user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const { currentPassword, newPassword } = req.body;
      const authService = new AuthService(this.em.fork());
      
      await authService.changePassword(req.user.id, currentPassword, newPassword);
      
      res.json({ message: 'Password changed successfully' });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Password change failed' 
      });
    }
  };

  /**
   * Update user role (admin only)
   */
  updateUserRole = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      const { userId, role } = req.body;
      
      if (!userId || !role) {
        res.status(400).json({ error: 'User ID and role are required' });
        return;
      }

      const authService = new AuthService(this.em.fork());
      await authService.updateUserRole(req.user.id, userId, role);
      
      res.json({ message: 'User role updated successfully' });
    } catch (error) {
      res.status(400).json({ 
        error: error instanceof Error ? error.message : 'Role update failed' 
      });
    }
  };
}
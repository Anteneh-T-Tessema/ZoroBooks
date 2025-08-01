import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '../models/User';
import { Organization } from '../models/Organization';
import { AuditLogger } from '../utils/auditLogger';

// Extend Express Request interface to include user and organization
declare global {
  namespace Express {
    interface Request {
      user?: User;
      organization?: Organization;
    }
  }
}

export interface JWTPayload {
  userId: string;
  organizationId: string;
  role: string;
  email: string;
}

export class AuthMiddleware {
  private static readonly JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';
  private static readonly JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

  /**
   * Generate JWT token for authenticated user
   */
  static generateToken(user: User): string {
    const payload: JWTPayload = {
      userId: user.id,
      organizationId: user.organization.id,
      role: user.role,
      email: user.email
    };

    return jwt.sign(payload, this.JWT_SECRET, {
      expiresIn: this.JWT_EXPIRES_IN,
      issuer: 'aria-finance',
      audience: 'aria-finance-users'
    } as jwt.SignOptions);
  }

  /**
   * Verify JWT token and extract payload
   */
  static verifyToken(token: string): JWTPayload {
    try {
      return jwt.verify(token, this.JWT_SECRET, {
        issuer: 'aria-finance',
        audience: 'aria-finance-users'
      } as jwt.VerifyOptions) as JWTPayload;
    } catch (error) {
      throw new Error('Invalid or expired token');
    }
  }

  /**
   * Authentication middleware - verifies JWT token
   */
  static authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const authHeader = req.headers.authorization;
      
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        await AuditLogger.logAuthEvent(
          undefined,
          'failed_login',
          false,
          req.ip,
          req.get('User-Agent'),
          'Missing or invalid authorization header'
        );
        res.status(401).json({ error: 'Authentication token required' });
        return;
      }

      const token = authHeader.substring(7); // Remove 'Bearer ' prefix
      const payload = AuthMiddleware.verifyToken(token);

      // In a real implementation, you would fetch the user from database
      // For now, we'll create a mock user object from the token payload
      const user = {
        id: payload.userId,
        email: payload.email,
        role: payload.role,
        organization: { id: payload.organizationId }
      } as User;

      const organization = {
        id: payload.organizationId
      } as Organization;

      req.user = user;
      req.organization = organization;

      // Log successful authentication
      await AuditLogger.logAuthEvent(
        payload.userId,
        'token_refresh',
        true,
        req.ip,
        req.get('User-Agent')
      );

      next();
    } catch (error) {
      await AuditLogger.logAuthEvent(
        undefined,
        'failed_login',
        false,
        req.ip,
        req.get('User-Agent'),
        error instanceof Error ? error.message : 'Token verification failed'
      );
      res.status(401).json({ error: 'Invalid authentication token' });
    }
  };

  /**
   * Role-based authorization middleware
   */
  static authorize = (allowedRoles: string[]) => {
    return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
      if (!req.user) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }

      if (!allowedRoles.includes(req.user.role)) {
        await AuditLogger.logSecurityEvent(
          req.user.id,
          'authorization_failed',
          {
            requiredRoles: allowedRoles,
            userRole: req.user.role,
            path: req.path,
            method: req.method
          },
          req.ip,
          false
        );
        res.status(403).json({ error: 'Insufficient permissions' });
        return;
      }

      next();
    };
  };

  /**
   * Organization isolation middleware - ensures users can only access their organization's data
   */
  static enforceOrganizationIsolation = (req: Request, res: Response, next: NextFunction): void => {
    if (!req.organization) {
      res.status(401).json({ error: 'Organization context required' });
      return;
    }

    // Add organization filter to request for use in services
    req.query.organizationId = req.organization.id;
    
    next();
  };
}
import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { EntityManager } from "@mikro-orm/core";
import { CustomerPortalAccess } from "../models/CustomerPortalAccess";
import { CustomerPortalSession } from "../models/CustomerPortalSession";
import { Customer } from "../models/Customer";
import { logger, LogCategory, LogLevel } from "../utils/logger";

// Extend Request interface to include portal-specific properties
declare global {
  namespace Express {
    interface Request {
      portalAccess?: CustomerPortalAccess;
      customer?: Customer;
      session?: CustomerPortalSession;
    }
  }
}

export interface AuthenticatedPortalRequest extends Request {
  portalAccess: CustomerPortalAccess;
  customer: Customer;
  session: CustomerPortalSession;
}

/**
 * Customer Portal JWT Authentication middleware
 */
export function authenticatePortalToken(em: EntityManager) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
          success: false,
          message: "Access token required",
        });
      }

      const token = authHeader.substring(7);
      const JWT_SECRET =
        process.env.CUSTOMER_PORTAL_JWT_SECRET ||
        process.env.JWT_SECRET ||
        "portal-secret-key";

      try {
        const decoded = jwt.verify(token, JWT_SECRET) as any;

        // Verify this is a customer portal token
        if (decoded.type !== "customer_portal") {
          return res.status(401).json({
            success: false,
            message: "Invalid token type",
          });
        }

        // Get portal access from database
        const portalAccess = await em.findOne(
          CustomerPortalAccess,
          { id: decoded.sub, isActive: true },
          { populate: ["customer", "customer.organization"] }
        );

        if (!portalAccess) {
          return res.status(401).json({
            success: false,
            message: "Invalid token - portal access not found",
          });
        }

        // Get session if provided
        let session: CustomerPortalSession | null = null;
        if (decoded.session) {
          session = await em.findOne(CustomerPortalSession, {
            id: decoded.session,
            customerPortalAccess: portalAccess.id,
            isActive: true,
          });

          if (!session || session.isExpired()) {
            return res.status(401).json({
              success: false,
              message: "Session expired",
            });
          }

          // Update session activity
          session.updateActivity();
          await em.persistAndFlush(session);
        }

        // Check if account is locked
        if (portalAccess.isLocked()) {
          return res.status(423).json({
            success: false,
            message: "Account is temporarily locked",
          });
        }

        // Attach to request
        req.portalAccess = portalAccess;
        req.customer = portalAccess.customer;
        if (session) {
          req.session = session;
        }

        next();
      } catch (jwtError) {
        return res.status(401).json({
          success: false,
          message: "Invalid or expired token",
        });
      }
    } catch (error) {
      logger.log(
        LogCategory.AUTH,
        LogLevel.ERROR,
        "Portal authentication middleware error",
        { error }
      );
      return res.status(500).json({
        success: false,
        message: "Authentication failed",
      });
    }
  };
}

/**
 * Require MFA verification for sensitive operations
 */
export function requireMfaVerification(em: EntityManager) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const portalAccess = req.portalAccess;
      const session = req.session;

      if (!portalAccess) {
        return res.status(401).json({
          success: false,
          message: "Authentication required",
        });
      }

      // If MFA is enabled, check if current session has MFA verification
      if (portalAccess.mfaEnabled) {
        if (!session || !session.securityFlags?.requiresMfaVerification) {
          return res.status(403).json({
            success: false,
            message: "MFA verification required for this operation",
            requiresMfaVerification: true,
          });
        }
      }

      next();
    } catch (error) {
      logger.log(
        LogCategory.AUTH,
        LogLevel.ERROR,
        "Portal MFA verification middleware error",
        { error }
      );
      return res.status(500).json({
        success: false,
        message: "MFA verification failed",
      });
    }
  };
}

/**
 * Check if password change is required
 */
export function checkPasswordChangeRequired(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const portalAccess = req.portalAccess;

  if (!portalAccess) {
    return res.status(401).json({
      success: false,
      message: "Authentication required",
    });
  }

  if (portalAccess.requirePasswordChange) {
    // Allow only password change and logout endpoints
    const allowedPaths = [
      "/api/portal/auth/change-password",
      "/api/portal/auth/logout",
    ];
    if (!allowedPaths.includes(req.path)) {
      return res.status(403).json({
        success: false,
        message: "Password change required",
        requiresPasswordChange: true,
      });
    }
  }

  next();
}

/**
 * Rate limiting for portal authentication attempts
 */
export function portalRateLimit(em: EntityManager) {
  const attempts = new Map<string, { count: number; resetTime: number }>();
  const MAX_ATTEMPTS = 10;
  const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || "unknown";
    const now = Date.now();

    // Clean up expired entries
    for (const [ip, data] of attempts.entries()) {
      if (now > data.resetTime) {
        attempts.delete(ip);
      }
    }

    const current = attempts.get(key);
    if (!current) {
      attempts.set(key, { count: 1, resetTime: now + WINDOW_MS });
      return next();
    }

    if (current.count >= MAX_ATTEMPTS) {
      logger.log(
        LogCategory.AUTH,
        LogLevel.WARN,
        "Portal rate limit exceeded",
        {
          ipAddress: key,
          attempts: current.count,
        }
      );

      return res.status(429).json({
        success: false,
        message: "Too many authentication attempts. Please try again later.",
        retryAfter: Math.ceil((current.resetTime - now) / 1000),
      });
    }

    current.count++;
    next();
  };
}

/**
 * Optional portal authentication (doesn't fail if no token)
 */
export function optionalPortalAuth(em: EntityManager) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return next();
      }

      const token = authHeader.substring(7);
      const JWT_SECRET =
        process.env.CUSTOMER_PORTAL_JWT_SECRET ||
        process.env.JWT_SECRET ||
        "portal-secret-key";

      try {
        const decoded = jwt.verify(token, JWT_SECRET) as any;

        if (decoded.type === "customer_portal") {
          const portalAccess = await em.findOne(
            CustomerPortalAccess,
            { id: decoded.sub, isActive: true },
            { populate: ["customer"] }
          );

          if (portalAccess && !portalAccess.isLocked()) {
            req.portalAccess = portalAccess;
            req.customer = portalAccess.customer;

            if (decoded.session) {
              const session = await em.findOne(CustomerPortalSession, {
                id: decoded.session,
                customerPortalAccess: portalAccess.id,
                isActive: true,
              });

              if (session && !session.isExpired()) {
                req.session = session;
                session.updateActivity();
                await em.persistAndFlush(session);
              }
            }
          }
        }
      } catch (jwtError) {
        // Ignore JWT errors for optional auth
      }

      next();
    } catch (error) {
      logger.log(
        LogCategory.AUTH,
        LogLevel.ERROR,
        "Optional portal auth middleware error",
        { error }
      );
      next();
    }
  };
}

/**
 * Validate session token from cookie or header
 */
export function validatePortalSession(em: EntityManager) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Try to get session token from header or cookie
      const sessionToken =
        (req.headers["x-session-token"] as string) ||
        req.cookies.portalSessionToken;

      if (!sessionToken) {
        return next();
      }

      const session = await em.findOne(
        CustomerPortalSession,
        { sessionToken, isActive: true },
        { populate: ["customerPortalAccess", "customerPortalAccess.customer"] }
      );

      if (session && !session.isExpired()) {
        req.session = session;
        req.portalAccess = session.customerPortalAccess;
        req.customer = session.customerPortalAccess.customer;

        // Update activity
        session.updateActivity();
        await em.persistAndFlush(session);
      }

      next();
    } catch (error) {
      logger.log(
        LogCategory.AUTH,
        LogLevel.ERROR,
        "Portal session validation middleware error",
        { error }
      );
      next();
    }
  };
}

/**
 * Security headers for portal requests
 */
export function portalSecurityHeaders(
  req: Request,
  res: Response,
  next: NextFunction
) {
  // Set security headers specific to customer portal
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'"
  );

  next();
}

/**
 * Log portal access attempts
 */
export function logPortalAccess(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const originalSend = res.send;

  res.send = function (data) {
    // Log successful portal access
    if (req.portalAccess && res.statusCode < 400) {
      logger.log(LogCategory.AUTH, LogLevel.INFO, "Portal access", {
        customerId: req.customer?.id,
        portalAccessId: req.portalAccess.id,
        path: req.path,
        method: req.method,
        ipAddress: req.ip,
        userAgent: req.get("User-Agent"),
      });
    }

    return originalSend.call(this, data);
  };

  next();
}

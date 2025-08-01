import { Request, Response, NextFunction } from 'express';
import { RealTimePolicyValidationService } from '../services/RealTimePolicyValidationService';
import { ExpenseData } from '../services/PolicyViolationService';
import { logger, LogCategory } from '../utils/logger';

export interface PolicyValidationRequest extends Request {
  policyValidation?: {
    result: any;
    canProceed: boolean;
    violations: any[];
    warnings: any[];
  };
}

/**
 * Middleware to automatically validate expenses against policies
 */
export function policyValidationMiddleware(options: {
  enforceBlocking?: boolean;
  includeWarnings?: boolean;
  skipValidation?: (req: Request) => boolean;
} = {}) {
  const {
    enforceBlocking = true,
    includeWarnings = true,
    skipValidation
  } = options;

  return async (req: PolicyValidationRequest, res: Response, next: NextFunction) => {
    try {
      // Skip validation if specified
      if (skipValidation && skipValidation(req)) {
        return next();
      }

      // Extract expense data from request
      const expenseData = extractExpenseData(req);
      if (!expenseData) {
        return next(); // No expense data to validate
      }

      const organizationId = req.body.organizationId || req.query.organizationId || req.headers['x-organization-id'];
      const userId = req.user?.id;

      if (!organizationId || !userId) {
        logger.warn(LogCategory.POLICY, 'Policy validation skipped - missing organization or user', {
          hasOrganizationId: !!organizationId,
          hasUserId: !!userId
        });
        return next();
      }

      // Perform validation
      const validationService = new RealTimePolicyValidationService(null as any);
      const validationResult = await validationService.validateExpenseRealTime(
        expenseData,
        organizationId as string,
        userId
      );

      // Attach validation result to request
      req.policyValidation = {
        result: validationResult,
        canProceed: validationResult.canProceed,
        violations: validationResult.violations,
        warnings: validationResult.warnings
      };

      // Check if we should block the request
      if (enforceBlocking && !validationResult.canProceed) {
        logger.warn(LogCategory.POLICY, 'Request blocked due to policy violations', {
          expenseId: expenseData.id,
          violationsCount: validationResult.violations.length,
          violations: validationResult.violations.map(v => v.message)
        });

        return res.status(400).json({
          success: false,
          error: 'Policy violations detected',
          message: 'This expense cannot be processed due to policy violations',
          data: {
            violations: validationResult.violations,
            warnings: includeWarnings ? validationResult.warnings : undefined,
            complianceScore: validationResult.complianceScore,
            nextSteps: validationResult.nextSteps
          }
        });
      }

      // Log warnings if present
      if (validationResult.warnings.length > 0) {
        logger.info(LogCategory.POLICY, 'Policy warnings detected', {
          expenseId: expenseData.id,
          warningsCount: validationResult.warnings.length,
          warnings: validationResult.warnings.map(w => w.message)
        });
      }

      next();
    } catch (error) {
      logger.error(LogCategory.POLICY, 'Policy validation middleware error', 
        { url: req.url, method: req.method }, error as Error);
      
      // Don't block the request on validation errors, just log and continue
      next();
    }
  };
}

/**
 * Middleware to require policy compliance
 */
export function requirePolicyCompliance(minimumScore: number = 70) {
  return async (req: PolicyValidationRequest, res: Response, next: NextFunction) => {
    if (!req.policyValidation) {
      return res.status(500).json({
        success: false,
        error: 'Policy validation not performed',
        message: 'Policy validation middleware must be applied before compliance check'
      });
    }

    const { result } = req.policyValidation;
    
    if (result.complianceScore < minimumScore) {
      return res.status(400).json({
        success: false,
        error: 'Insufficient compliance score',
        message: `Compliance score ${result.complianceScore} is below required minimum of ${minimumScore}`,
        data: {
          currentScore: result.complianceScore,
          requiredScore: minimumScore,
          violations: result.violations,
          warnings: result.warnings,
          nextSteps: result.nextSteps
        }
      });
    }

    next();
  };
}

/**
 * Middleware to add policy validation headers to response
 */
export function addPolicyValidationHeaders() {
  return (req: PolicyValidationRequest, res: Response, next: NextFunction) => {
    if (req.policyValidation) {
      const { result } = req.policyValidation;
      
      res.setHeader('X-Policy-Compliance-Score', result.complianceScore.toString());
      res.setHeader('X-Policy-Violations-Count', result.violations.length.toString());
      res.setHeader('X-Policy-Warnings-Count', result.warnings.length.toString());
      res.setHeader('X-Policy-Can-Proceed', result.canProceed.toString());
    }

    next();
  };
}

/**
 * Extract expense data from request
 */
function extractExpenseData(req: Request): ExpenseData | null {
  // Try different locations where expense data might be
  let expenseData = req.body.expense || req.body.expenseData || req.body;

  // Check if this looks like expense data
  if (!expenseData.amount && !expenseData.category && !expenseData.description) {
    return null;
  }

  // Ensure required fields are present
  const data: ExpenseData = {
    id: expenseData.id || `temp_${Date.now()}`,
    amount: Number(expenseData.amount) || 0,
    currency: expenseData.currency || 'USD',
    category: expenseData.category || 'uncategorized',
    description: expenseData.description || '',
    date: expenseData.date ? new Date(expenseData.date) : new Date(),
    userId: expenseData.userId || req.user?.id || 'unknown',
    userRole: expenseData.userRole || req.user?.role || 'employee',
    department: expenseData.department || req.user?.department || 'unknown',
    hasReceipt: Boolean(expenseData.hasReceipt || expenseData.receiptUrl),
    receiptUrl: expenseData.receiptUrl,
    projectId: expenseData.projectId,
    clientId: expenseData.clientId,
    metadata: expenseData.metadata || {}
  };

  return data;
}

/**
 * Middleware factory for different validation levels
 */
export const policyValidation = {
  /**
   * Strict validation - blocks on any violation
   */
  strict: () => policyValidationMiddleware({ 
    enforceBlocking: true, 
    includeWarnings: true 
  }),

  /**
   * Lenient validation - allows warnings, blocks only critical violations
   */
  lenient: () => policyValidationMiddleware({ 
    enforceBlocking: false, 
    includeWarnings: true 
  }),

  /**
   * Warning only - logs violations but doesn't block
   */
  warningOnly: () => policyValidationMiddleware({ 
    enforceBlocking: false, 
    includeWarnings: true 
  }),

  /**
   * Skip validation for specific conditions
   */
  conditional: (skipCondition: (req: Request) => boolean) => 
    policyValidationMiddleware({ 
      enforceBlocking: true, 
      includeWarnings: true,
      skipValidation: skipCondition
    }),

  /**
   * Require minimum compliance score
   */
  requireCompliance: (score: number) => [
    policyValidationMiddleware(),
    requirePolicyCompliance(score)
  ],

  /**
   * Add validation info to response headers
   */
  withHeaders: () => [
    policyValidationMiddleware(),
    addPolicyValidationHeaders()
  ]
};
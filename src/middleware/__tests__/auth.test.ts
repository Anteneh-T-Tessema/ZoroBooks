import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AuthMiddleware, JWTPayload } from '../auth';
import { User } from '../../models/User';
import { Organization } from '../../models/Organization';

// Mock jwt
jest.mock('jsonwebtoken', () => ({
  sign: jest.fn(),
  verify: jest.fn()
}));

const mockedJwt = require('jsonwebtoken');

describe('AuthMiddleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      headers: {},
      query: {}
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };
    mockNext = jest.fn();
    jest.clearAllMocks();
  });

  describe('generateToken', () => {
    it('should generate a valid JWT token', () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        role: 'admin',
        organization: { id: 'org-123' }
      } as User;

      const expectedPayload: JWTPayload = {
        userId: 'user-123',
        organizationId: 'org-123',
        role: 'admin',
        email: 'test@example.com'
      };

      mockedJwt.sign.mockReturnValue('mock-token');

      const token = AuthMiddleware.generateToken(mockUser);

      expect(mockedJwt.sign).toHaveBeenCalledWith(
        expectedPayload,
        'your-secret-key',
        {
          expiresIn: '24h',
          issuer: 'aria-finance',
          audience: 'aria-finance-users'
        }
      );
      expect(token).toBe('mock-token');
    });
  });

  describe('verifyToken', () => {
    it('should verify and return token payload', () => {
      const mockPayload: JWTPayload = {
        userId: 'user-123',
        organizationId: 'org-123',
        role: 'admin',
        email: 'test@example.com'
      };

      mockedJwt.verify.mockReturnValue(mockPayload);

      const result = AuthMiddleware.verifyToken('valid-token');

      expect(mockedJwt.verify).toHaveBeenCalledWith(
        'valid-token',
        'your-secret-key',
        {
          issuer: 'aria-finance',
          audience: 'aria-finance-users'
        }
      );
      expect(result).toEqual(mockPayload);
    });

    it('should throw error for invalid token', () => {
      mockedJwt.verify.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      expect(() => AuthMiddleware.verifyToken('invalid-token')).toThrow('Invalid or expired token');
    });
  });

  describe('authenticate middleware', () => {
    it('should authenticate valid token and set user context', async () => {
      const mockPayload: JWTPayload = {
        userId: 'user-123',
        organizationId: 'org-123',
        role: 'admin',
        email: 'test@example.com'
      };

      mockRequest.headers = {
        authorization: 'Bearer valid-token'
      };

      mockedJwt.verify.mockReturnValue(mockPayload);

      await AuthMiddleware.authenticate(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockRequest.user).toEqual({
        id: 'user-123',
        email: 'test@example.com',
        role: 'admin',
        organization: { id: 'org-123' }
      });
      expect(mockRequest.organization).toEqual({ id: 'org-123' });
      expect(mockNext).toHaveBeenCalled();
    });

    it('should return 401 when no authorization header', async () => {
      await AuthMiddleware.authenticate(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Authentication token required' });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should return 401 when authorization header is malformed', async () => {
      mockRequest.headers = {
        authorization: 'InvalidFormat token'
      };

      await AuthMiddleware.authenticate(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Authentication token required' });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should return 401 when token is invalid', async () => {
      mockRequest.headers = {
        authorization: 'Bearer invalid-token'
      };

      mockedJwt.verify.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      await AuthMiddleware.authenticate(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Invalid authentication token' });
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  describe('authorize middleware', () => {
    beforeEach(() => {
      mockRequest.user = {
        id: 'user-123',
        role: 'accountant'
      } as User;
    });

    it('should allow access when user has required role', () => {
      const middleware = AuthMiddleware.authorize(['admin', 'accountant']);

      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should deny access when user lacks required role', () => {
      const middleware = AuthMiddleware.authorize(['admin']);

      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(403);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Insufficient permissions' });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should return 401 when user is not authenticated', () => {
      mockRequest.user = undefined;
      const middleware = AuthMiddleware.authorize(['admin']);

      middleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Authentication required' });
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  describe('enforceOrganizationIsolation middleware', () => {
    it('should add organization filter to query', () => {
      mockRequest.organization = { id: 'org-123' } as Organization;

      AuthMiddleware.enforceOrganizationIsolation(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockRequest.query?.organizationId).toBe('org-123');
      expect(mockNext).toHaveBeenCalled();
    });

    it('should return 401 when organization context is missing', () => {
      AuthMiddleware.enforceOrganizationIsolation(
        mockRequest as Request,
        mockResponse as Response,
        mockNext
      );

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({ error: 'Organization context required' });
      expect(mockNext).not.toHaveBeenCalled();
    });
  });
});
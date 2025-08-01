import { EntityManager } from '@mikro-orm/core';
import { AuthService, LoginRequest, RegisterRequest } from '../AuthService';
import { User } from '../../models/User';
import { Organization } from '../../models/Organization';
import { PasswordUtils } from '../../utils/password';
import { AuthMiddleware } from '../../middleware/auth';

// Mock dependencies
jest.mock('../../utils/password');
jest.mock('../../middleware/auth');
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid')
}));

const mockedPasswordUtils = PasswordUtils as jest.Mocked<typeof PasswordUtils>;
const mockedAuthMiddleware = AuthMiddleware as jest.Mocked<typeof AuthMiddleware>;

describe('AuthService', () => {
  let authService: AuthService;
  let mockEntityManager: jest.Mocked<EntityManager>;

  beforeEach(() => {
    mockEntityManager = {
      findOne: jest.fn(),
      persistAndFlush: jest.fn()
    } as any;

    authService = new AuthService(mockEntityManager);
    jest.clearAllMocks();
  });

  describe('login', () => {
    const loginData: LoginRequest = {
      email: 'test@example.com',
      password: 'password123'
    };

    it('should successfully login with valid credentials', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        password_hash: 'hashed-password',
        role: 'admin',
        organization: { id: 'org-123' }
      } as User;

      mockEntityManager.findOne.mockResolvedValue(mockUser);
      mockedPasswordUtils.verifyPassword.mockResolvedValue(true);
      mockedAuthMiddleware.generateToken.mockReturnValue('jwt-token');

      const result = await authService.login(loginData);

      expect(mockEntityManager.findOne).toHaveBeenCalledWith(
        User,
        { email: 'test@example.com' },
        { populate: ['organization'] }
      );
      expect(mockedPasswordUtils.verifyPassword).toHaveBeenCalledWith('password123', 'hashed-password');
      expect(mockedAuthMiddleware.generateToken).toHaveBeenCalledWith(mockUser);
      expect(result).toEqual({
        user: {
          id: 'user-123',
          email: 'test@example.com',
          role: 'admin',
          organizationId: 'org-123'
        },
        token: 'jwt-token',
        expiresIn: '24h'
      });
    });

    it('should throw error when user not found', async () => {
      mockEntityManager.findOne.mockResolvedValue(null);

      await expect(authService.login(loginData)).rejects.toThrow('Invalid email or password');
    });

    it('should throw error when password is invalid', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        password_hash: 'hashed-password',
        role: 'admin',
        organization: { id: 'org-123' }
      } as User;

      mockEntityManager.findOne.mockResolvedValue(mockUser);
      mockedPasswordUtils.verifyPassword.mockResolvedValue(false);

      await expect(authService.login(loginData)).rejects.toThrow('Invalid email or password');
    });
  });

  describe('register', () => {
    const registerData: RegisterRequest = {
      email: 'new@example.com',
      password: 'StrongPass123!',
      organizationName: 'Test Org'
    };

    it('should successfully register new user and organization', async () => {
      mockEntityManager.findOne.mockResolvedValue(null); // User doesn't exist
      mockedPasswordUtils.validatePasswordStrength.mockReturnValue({
        isValid: true,
        errors: []
      });
      mockedPasswordUtils.hashPassword.mockResolvedValue('hashed-password');
      mockedAuthMiddleware.generateToken.mockReturnValue('jwt-token');

      const result = await authService.register(registerData);

      expect(mockEntityManager.findOne).toHaveBeenCalledWith(User, { email: 'new@example.com' });
      expect(mockedPasswordUtils.validatePasswordStrength).toHaveBeenCalledWith('StrongPass123!');
      expect(mockedPasswordUtils.hashPassword).toHaveBeenCalledWith('StrongPass123!');
      expect(mockEntityManager.persistAndFlush).toHaveBeenCalled();
      expect(result).toEqual({
        user: {
          id: 'mock-uuid',
          email: 'new@example.com',
          role: 'admin',
          organizationId: 'mock-uuid'
        },
        token: 'jwt-token',
        expiresIn: '24h'
      });
    });

    it('should throw error when user already exists', async () => {
      const existingUser = { id: 'existing-user' } as User;
      mockEntityManager.findOne.mockResolvedValue(existingUser);

      await expect(authService.register(registerData)).rejects.toThrow('User with this email already exists');
    });

    it('should throw error when password is weak', async () => {
      mockEntityManager.findOne.mockResolvedValue(null);
      mockedPasswordUtils.validatePasswordStrength.mockReturnValue({
        isValid: false,
        errors: ['Password too weak']
      });

      await expect(authService.register(registerData)).rejects.toThrow('Password validation failed: Password too weak');
    });
  });

  describe('refreshToken', () => {
    it('should successfully refresh valid token', async () => {
      const mockPayload = {
        userId: 'user-123',
        organizationId: 'org-123',
        role: 'admin',
        email: 'test@example.com'
      };

      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        role: 'admin',
        organization: { id: 'org-123' }
      } as User;

      mockedAuthMiddleware.verifyToken.mockReturnValue(mockPayload);
      mockEntityManager.findOne.mockResolvedValue(mockUser);
      mockedAuthMiddleware.generateToken.mockReturnValue('new-jwt-token');

      const result = await authService.refreshToken('old-token');

      expect(mockedAuthMiddleware.verifyToken).toHaveBeenCalledWith('old-token');
      expect(mockEntityManager.findOne).toHaveBeenCalledWith(
        User,
        { id: 'user-123' },
        { populate: ['organization'] }
      );
      expect(result.token).toBe('new-jwt-token');
    });

    it('should throw error when token is invalid', async () => {
      mockedAuthMiddleware.verifyToken.mockImplementation(() => {
        throw new Error('Invalid token');
      });

      await expect(authService.refreshToken('invalid-token')).rejects.toThrow('Invalid token for refresh');
    });

    it('should throw error when user not found', async () => {
      const mockPayload = {
        userId: 'user-123',
        organizationId: 'org-123',
        role: 'admin',
        email: 'test@example.com'
      };

      mockedAuthMiddleware.verifyToken.mockReturnValue(mockPayload);
      mockEntityManager.findOne.mockResolvedValue(null);

      await expect(authService.refreshToken('valid-token')).rejects.toThrow('Invalid token for refresh');
    });
  });

  describe('changePassword', () => {
    it('should successfully change password', async () => {
      const mockUser = {
        id: 'user-123',
        password_hash: 'old-hash',
        updated_at: new Date()
      } as User;

      mockEntityManager.findOne.mockResolvedValue(mockUser);
      mockedPasswordUtils.verifyPassword.mockResolvedValue(true);
      mockedPasswordUtils.validatePasswordStrength.mockReturnValue({
        isValid: true,
        errors: []
      });
      mockedPasswordUtils.hashPassword.mockResolvedValue('new-hash');

      await authService.changePassword('user-123', 'oldPassword', 'NewPassword123!');

      expect(mockedPasswordUtils.verifyPassword).toHaveBeenCalledWith('oldPassword', 'old-hash');
      expect(mockedPasswordUtils.validatePasswordStrength).toHaveBeenCalledWith('NewPassword123!');
      expect(mockedPasswordUtils.hashPassword).toHaveBeenCalledWith('NewPassword123!');
      expect(mockEntityManager.persistAndFlush).toHaveBeenCalledWith(mockUser);
    });

    it('should throw error when user not found', async () => {
      mockEntityManager.findOne.mockResolvedValue(null);

      await expect(authService.changePassword('user-123', 'old', 'new')).rejects.toThrow('User not found');
    });

    it('should throw error when current password is incorrect', async () => {
      const mockUser = {
        id: 'user-123',
        password_hash: 'old-hash'
      } as User;

      mockEntityManager.findOne.mockResolvedValue(mockUser);
      mockedPasswordUtils.verifyPassword.mockResolvedValue(false);

      await expect(authService.changePassword('user-123', 'wrongPassword', 'NewPassword123!')).rejects.toThrow('Current password is incorrect');
    });
  });

  describe('getUserProfile', () => {
    it('should return user profile', async () => {
      const mockUser = {
        id: 'user-123',
        email: 'test@example.com',
        role: 'admin',
        created_at: new Date('2023-01-01'),
        organization: {
          id: 'org-123',
          name: 'Test Org'
        }
      } as User;

      mockEntityManager.findOne.mockResolvedValue(mockUser);

      const result = await authService.getUserProfile('user-123');

      expect(result).toEqual({
        id: 'user-123',
        email: 'test@example.com',
        role: 'admin',
        organization: {
          id: 'org-123',
          name: 'Test Org'
        },
        createdAt: new Date('2023-01-01')
      });
    });

    it('should throw error when user not found', async () => {
      mockEntityManager.findOne.mockResolvedValue(null);

      await expect(authService.getUserProfile('user-123')).rejects.toThrow('User not found');
    });
  });

  describe('updateUserRole', () => {
    it('should successfully update user role', async () => {
      const adminUser = {
        id: 'admin-123',
        role: 'admin',
        organization: { id: 'org-123' }
      } as User;

      const targetUser = {
        id: 'user-123',
        role: 'user',
        updated_at: new Date()
      } as User;

      mockEntityManager.findOne
        .mockResolvedValueOnce(adminUser) // First call for admin user
        .mockResolvedValueOnce(targetUser); // Second call for target user

      await authService.updateUserRole('admin-123', 'user-123', 'accountant');

      expect(mockEntityManager.persistAndFlush).toHaveBeenCalledWith(targetUser);
      expect(targetUser.role).toBe('accountant');
    });

    it('should throw error when admin user not found or not admin', async () => {
      mockEntityManager.findOne.mockResolvedValue(null);

      await expect(authService.updateUserRole('user-123', 'target-123', 'accountant')).rejects.toThrow('Only administrators can update user roles');
    });

    it('should throw error when target user not found', async () => {
      const adminUser = {
        id: 'admin-123',
        role: 'admin',
        organization: { id: 'org-123' }
      } as User;

      mockEntityManager.findOne
        .mockResolvedValueOnce(adminUser)
        .mockResolvedValueOnce(null);

      await expect(authService.updateUserRole('admin-123', 'user-123', 'accountant')).rejects.toThrow('User not found in your organization');
    });

    it('should throw error for invalid role', async () => {
      const adminUser = {
        id: 'admin-123',
        role: 'admin',
        organization: { id: 'org-123' }
      } as User;

      const targetUser = {
        id: 'user-123',
        role: 'user'
      } as User;

      mockEntityManager.findOne
        .mockResolvedValueOnce(adminUser)
        .mockResolvedValueOnce(targetUser);

      await expect(authService.updateUserRole('admin-123', 'user-123', 'invalid-role')).rejects.toThrow('Invalid role specified');
    });
  });
});
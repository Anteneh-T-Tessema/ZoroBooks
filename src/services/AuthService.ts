import { EntityManager } from '@mikro-orm/core';
import { User } from '../models/User';
import { Organization } from '../models/Organization';
import { PasswordUtils } from '../utils/password';
import { AuthMiddleware } from '../middleware/auth';
import { v4 as uuidv4 } from 'uuid';

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  organizationName: string;
  role?: string;
}

export interface AuthResponse {
  user: {
    id: string;
    email: string;
    role: string;
    organizationId: string;
  };
  token: string;
  expiresIn: string;
}

export class AuthService {
  constructor(private em: EntityManager) {}

  /**
   * Authenticate user with email and password
   */
  async login(loginData: LoginRequest): Promise<AuthResponse> {
    const { email, password } = loginData;

    // Find user by email
    const user = await this.em.findOne(User, { email }, { populate: ['organization'] });
    
    if (!user) {
      throw new Error('Invalid email or password');
    }

    // Verify password
    const isValidPassword = await PasswordUtils.verifyPassword(password, user.password_hash);
    
    if (!isValidPassword) {
      throw new Error('Invalid email or password');
    }

    // Generate JWT token
    const token = AuthMiddleware.generateToken(user);

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        organizationId: user.organization.id
      },
      token,
      expiresIn: '24h'
    };
  }

  /**
   * Register new user and organization
   */
  async register(registerData: RegisterRequest): Promise<AuthResponse> {
    const { email, password, organizationName, role = 'admin' } = registerData;

    // Check if user already exists
    const existingUser = await this.em.findOne(User, { email });
    if (existingUser) {
      throw new Error('User with this email already exists');
    }

    // Validate password strength
    const passwordValidation = PasswordUtils.validatePasswordStrength(password);
    if (!passwordValidation.isValid) {
      throw new Error(`Password validation failed: ${passwordValidation.errors.join(', ')}`);
    }

    // Hash password
    const passwordHash = await PasswordUtils.hashPassword(password);

    // Create organization
    const organization = new Organization();
    organization.id = uuidv4();
    organization.name = organizationName;
    organization.created_at = new Date();
    organization.updated_at = new Date();

    // Create user
    const user = new User();
    user.id = uuidv4();
    user.email = email;
    user.password_hash = passwordHash;
    user.role = role;
    user.organization = organization;
    user.created_at = new Date();
    user.updated_at = new Date();

    // Save to database
    await this.em.persistAndFlush([organization, user]);

    // Generate JWT token
    const token = AuthMiddleware.generateToken(user);

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        organizationId: organization.id
      },
      token,
      expiresIn: '24h'
    };
  }

  /**
   * Refresh JWT token
   */
  async refreshToken(currentToken: string): Promise<AuthResponse> {
    try {
      const payload = AuthMiddleware.verifyToken(currentToken);
      
      // Find user to ensure they still exist and are active
      const user = await this.em.findOne(User, { id: payload.userId }, { populate: ['organization'] });
      
      if (!user) {
        throw new Error('User not found');
      }

      // Generate new token
      const token = AuthMiddleware.generateToken(user);

      return {
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          organizationId: user.organization.id
        },
        token,
        expiresIn: '24h'
      };
    } catch (error) {
      throw new Error('Invalid token for refresh');
    }
  }

  /**
   * Change user password
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await this.em.findOne(User, { id: userId });
    
    if (!user) {
      throw new Error('User not found');
    }

    // Verify current password
    const isValidPassword = await PasswordUtils.verifyPassword(currentPassword, user.password_hash);
    
    if (!isValidPassword) {
      throw new Error('Current password is incorrect');
    }

    // Validate new password strength
    const passwordValidation = PasswordUtils.validatePasswordStrength(newPassword);
    if (!passwordValidation.isValid) {
      throw new Error(`Password validation failed: ${passwordValidation.errors.join(', ')}`);
    }

    // Hash new password
    const newPasswordHash = await PasswordUtils.hashPassword(newPassword);
    
    // Update user
    user.password_hash = newPasswordHash;
    user.updated_at = new Date();

    await this.em.persistAndFlush(user);
  }

  /**
   * Get user profile information
   */
  async getUserProfile(userId: string): Promise<{
    id: string;
    email: string;
    role: string;
    organization: {
      id: string;
      name: string;
    };
    createdAt: Date;
  }> {
    const user = await this.em.findOne(User, { id: userId }, { populate: ['organization'] });
    
    if (!user) {
      throw new Error('User not found');
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      organization: {
        id: user.organization.id,
        name: user.organization.name
      },
      createdAt: user.created_at
    };
  }

  /**
   * Update user role (admin only)
   */
  async updateUserRole(adminUserId: string, targetUserId: string, newRole: string): Promise<void> {
    // Verify admin user
    const adminUser = await this.em.findOne(User, { id: adminUserId }, { populate: ['organization'] });
    
    if (!adminUser || adminUser.role !== 'admin') {
      throw new Error('Only administrators can update user roles');
    }

    // Find target user in same organization
    const targetUser = await this.em.findOne(User, { 
      id: targetUserId, 
      organization: adminUser.organization 
    });
    
    if (!targetUser) {
      throw new Error('User not found in your organization');
    }

    // Validate role
    const validRoles = ['admin', 'accountant', 'user'];
    if (!validRoles.includes(newRole)) {
      throw new Error('Invalid role specified');
    }

    // Update role
    targetUser.role = newRole;
    targetUser.updated_at = new Date();

    await this.em.persistAndFlush(targetUser);
  }
}
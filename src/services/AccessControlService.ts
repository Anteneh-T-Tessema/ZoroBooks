import { EntityManager } from '@mikro-orm/core';
import { Request, Response, NextFunction } from 'express';
import { AuditLogService } from './AuditLogService';

export interface Permission {
  id: string;
  name: string;
  resource: string;
  action: string;
  description: string;
  category: 'CUSTOMER' | 'INVOICE' | 'PAYMENT' | 'REPORT' | 'ADMIN' | 'SYSTEM';
}

export interface Role {
  id: string;
  name: string;
  description: string;
  organizationId: string;
  permissions: Permission[];
  isSystemRole: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserRole {
  userId: string;
  roleId: string;
  organizationId: string;
  assignedBy: string;
  assignedAt: Date;
  expiresAt?: Date;
}

export interface AccessContext {
  userId: string;
  organizationId: string;
  userEmail: string;
  roles: Role[];
  permissions: Permission[];
  ipAddress: string;
  userAgent: string;
  sessionId?: string;
}

export interface ResourceAccess {
  resource: string;
  resourceId?: string;
  action: string;
  organizationId: string;
  additionalChecks?: (context: AccessContext) => Promise<boolean>;
}

export class AccessControlService {
  private auditLogService: AuditLogService;
  private permissionCache: Map<string, Permission[]> = new Map();
  private roleCache: Map<string, Role> = new Map();

  constructor(private em: EntityManager) {
    this.auditLogService = new AuditLogService(em);
    this.initializeSystemPermissions();
  }

  /**
   * Initialize system permissions and roles
   */
  private async initializeSystemPermissions(): Promise<void> {
    const systemPermissions: Omit<Permission, 'id'>[] = [
      // Customer permissions
      { name: 'customer:read', resource: 'CUSTOMER', action: 'READ', description: 'View customer information', category: 'CUSTOMER' },
      { name: 'customer:create', resource: 'CUSTOMER', action: 'CREATE', description: 'Create new customers', category: 'CUSTOMER' },
      { name: 'customer:update', resource: 'CUSTOMER', action: 'UPDATE', description: 'Update customer information', category: 'CUSTOMER' },
      { name: 'customer:delete', resource: 'CUSTOMER', action: 'DELETE', description: 'Delete customers', category: 'CUSTOMER' },
      
      // Invoice permissions
      { name: 'invoice:read', resource: 'INVOICE', action: 'READ', description: 'View invoices', category: 'INVOICE' },
      { name: 'invoice:create', resource: 'INVOICE', action: 'CREATE', description: 'Create new invoices', category: 'INVOICE' },
      { name: 'invoice:update', resource: 'INVOICE', action: 'UPDATE', description: 'Update invoices', category: 'INVOICE' },
      { name: 'invoice:delete', resource: 'INVOICE', action: 'DELETE', description: 'Delete invoices', category: 'INVOICE' },
      { name: 'invoice:send', resource: 'INVOICE', action: 'SEND', description: 'Send invoices to customers', category: 'INVOICE' },
      { name: 'invoice:pdf', resource: 'INVOICE', action: 'PDF', description: 'Generate invoice PDFs', category: 'INVOICE' },
      
      // Payment permissions
      { name: 'payment:read', resource: 'PAYMENT', action: 'READ', description: 'View payment information', category: 'PAYMENT' },
      { name: 'payment:process', resource: 'PAYMENT', action: 'PROCESS', description: 'Process payments', category: 'PAYMENT' },
      { name: 'payment:refund', resource: 'PAYMENT', action: 'REFUND', description: 'Process refunds', category: 'PAYMENT' },
      { name: 'payment:void', resource: 'PAYMENT', action: 'VOID', description: 'Void payments', category: 'PAYMENT' },
      
      // Report permissions
      { name: 'report:read', resource: 'REPORT', action: 'READ', description: 'View reports', category: 'REPORT' },
      { name: 'report:export', resource: 'REPORT', action: 'EXPORT', description: 'Export reports', category: 'REPORT' },
      { name: 'report:create', resource: 'REPORT', action: 'CREATE', description: 'Create custom reports', category: 'REPORT' },
      
      // Admin permissions
      { name: 'admin:user_management', resource: 'ADMIN', action: 'USER_MANAGEMENT', description: 'Manage users and roles', category: 'ADMIN' },
      { name: 'admin:system_settings', resource: 'ADMIN', action: 'SYSTEM_SETTINGS', description: 'Manage system settings', category: 'ADMIN' },
      { name: 'admin:audit_logs', resource: 'ADMIN', action: 'AUDIT_LOGS', description: 'View audit logs', category: 'ADMIN' },
      { name: 'admin:security', resource: 'ADMIN', action: 'SECURITY', description: 'Manage security settings', category: 'ADMIN' },
      
      // System permissions
      { name: 'system:backup', resource: 'SYSTEM', action: 'BACKUP', description: 'Create system backups', category: 'SYSTEM' },
      { name: 'system:restore', resource: 'SYSTEM', action: 'RESTORE', description: 'Restore from backups', category: 'SYSTEM' },
      { name: 'system:maintenance', resource: 'SYSTEM', action: 'MAINTENANCE', description: 'Perform system maintenance', category: 'SYSTEM' }
    ];

    // Create permissions if they don't exist
    for (const permissionData of systemPermissions) {
      const existingPermission = await this.em.findOne('Permission', { name: permissionData.name });
      if (!existingPermission) {
        const permission = this.em.create('Permission', {
          ...permissionData,
          id: this.generateId()
        });
        await this.em.persistAndFlush(permission);
      }
    }

    // Create default roles
    await this.createDefaultRoles();
  }

  /**
   * Create default system roles
   */
  private async createDefaultRoles(): Promise<void> {
    const defaultRoles = [
      {
        name: 'Super Admin',
        description: 'Full system access',
        permissions: ['*'] // All permissions
      },
      {
        name: 'Admin',
        description: 'Administrative access',
        permissions: [
          'customer:*', 'invoice:*', 'payment:*', 'report:*',
          'admin:user_management', 'admin:system_settings', 'admin:audit_logs'
        ]
      },
      {
        name: 'Finance Manager',
        description: 'Financial operations access',
        permissions: [
          'customer:read', 'customer:update',
          'invoice:*', 'payment:*', 'report:*'
        ]
      },
      {
        name: 'Accountant',
        description: 'Accounting and reporting access',
        permissions: [
          'customer:read', 'invoice:read', 'invoice:create', 'invoice:update',
          'payment:read', 'report:*'
        ]
      },
      {
        name: 'Sales',
        description: 'Customer and invoice management',
        permissions: [
          'customer:*', 'invoice:read', 'invoice:create', 'invoice:update', 'invoice:send',
          'payment:read', 'report:read'
        ]
      },
      {
        name: 'Viewer',
        description: 'Read-only access',
        permissions: [
          'customer:read', 'invoice:read', 'payment:read', 'report:read'
        ]
      }
    ];

    for (const roleData of defaultRoles) {
      const existingRole = await this.em.findOne('Role', { 
        name: roleData.name, 
        isSystemRole: true 
      });
      
      if (!existingRole) {
        const permissions = await this.resolvePermissions(roleData.permissions);
        const role = this.em.create('Role', {
          id: this.generateId(),
          name: roleData.name,
          description: roleData.description,
          organizationId: 'SYSTEM',
          permissions,
          isSystemRole: true,
          createdAt: new Date(),
          updatedAt: new Date()
        });
        
        await this.em.persistAndFlush(role);
      }
    }
  }

  /**
   * Check if user has permission to perform action
   */
  async hasPermission(
    userId: string,
    organizationId: string,
    resource: string,
    action: string,
    resourceId?: string
  ): Promise<boolean> {
    try {
      const context = await this.getUserAccessContext(userId, organizationId);
      
      // Check if user has the specific permission
      const hasDirectPermission = context.permissions.some(permission =>
        (permission.resource === resource || permission.resource === '*') &&
        (permission.action === action || permission.action === '*')
      );

      if (hasDirectPermission) {
        return true;
      }

      // Check wildcard permissions
      const hasWildcardPermission = context.permissions.some(permission =>
        permission.name === '*' || 
        permission.name === `${resource}:*` ||
        permission.name === `*:${action}`
      );

      return hasWildcardPermission;
    } catch (error) {
      console.error('Permission check failed:', error);
      return false;
    }
  }

  /**
   * Middleware to check resource access
   */
  requirePermission(resource: string, action: string, options: {
    resourceIdParam?: string;
    additionalChecks?: (context: AccessContext, req: Request) => Promise<boolean>;
  } = {}) {
    return async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user = req.user as any;
        if (!user) {
          await this.auditLogService.logSecurityEvent(
            'UNAUTHORIZED_ACCESS_ATTEMPT',
            { resource, action, path: req.path },
            'HIGH',
            this.getClientIpAddress(req),
            req.headers['user-agent'] || 'Unknown'
          );
          
          return res.status(401).json({
            success: false,
            error: {
              code: 'UNAUTHORIZED',
              message: 'Authentication required'
            }
          });
        }

        const resourceId = options.resourceIdParam ? req.params[options.resourceIdParam] : undefined;
        
        const hasPermission = await this.hasPermission(
          user.id,
          user.organizationId,
          resource,
          action,
          resourceId
        );

        if (!hasPermission) {
          await this.auditLogService.logFromRequest(
            req,
            `PERMISSION_DENIED_${action}`,
            resource,
            { resourceId, requiredPermission: `${resource}:${action}` },
            {
              severity: 'HIGH',
              category: 'AUTHORIZATION',
              success: false,
              errorMessage: 'Insufficient permissions'
            }
          );

          return res.status(403).json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'Insufficient permissions',
              details: `Required permission: ${resource}:${action}`
            }
          });
        }

        // Additional custom checks
        if (options.additionalChecks) {
          const context = await this.getUserAccessContext(user.id, user.organizationId);
          const additionalCheckPassed = await options.additionalChecks(context, req);
          
          if (!additionalCheckPassed) {
            await this.auditLogService.logFromRequest(
              req,
              `ACCESS_DENIED_ADDITIONAL_CHECK`,
              resource,
              { resourceId, reason: 'Additional access check failed' },
              {
                severity: 'HIGH',
                category: 'AUTHORIZATION',
                success: false,
                errorMessage: 'Additional access check failed'
              }
            );

            return res.status(403).json({
              success: false,
              error: {
                code: 'FORBIDDEN',
                message: 'Access denied by additional security check'
              }
            });
          }
        }

        // Log successful access
        await this.auditLogService.logFromRequest(
          req,
          `ACCESS_GRANTED_${action}`,
          resource,
          { resourceId },
          {
            severity: 'LOW',
            category: 'AUTHORIZATION',
            success: true
          }
        );

        next();
      } catch (error) {
        console.error('Permission middleware error:', error);
        res.status(500).json({
          success: false,
          error: {
            code: 'PERMISSION_CHECK_FAILED',
            message: 'Failed to verify permissions'
          }
        });
      }
    };
  }

  /**
   * Get user's access context (roles and permissions)
   */
  async getUserAccessContext(userId: string, organizationId: string): Promise<AccessContext> {
    const cacheKey = `${userId}:${organizationId}`;
    
    // Check cache first
    if (this.permissionCache.has(cacheKey)) {
      const cachedPermissions = this.permissionCache.get(cacheKey)!;
      return {
        userId,
        organizationId,
        userEmail: '', // Would be populated from user data
        roles: [],
        permissions: cachedPermissions,
        ipAddress: '',
        userAgent: ''
      };
    }

    // Get user roles
    const userRoles = await this.em.find('UserRole', {
      userId,
      organizationId,
      $or: [
        { expiresAt: null },
        { expiresAt: { $gt: new Date() } }
      ]
    }, { populate: ['role', 'role.permissions'] });

    const roles: Role[] = userRoles.map(ur => ur.role);
    const permissions: Permission[] = [];

    // Collect all permissions from roles
    roles.forEach(role => {
      permissions.push(...role.permissions);
    });

    // Remove duplicates
    const uniquePermissions = permissions.filter((permission, index, self) =>
      index === self.findIndex(p => p.id === permission.id)
    );

    // Cache permissions for 5 minutes
    this.permissionCache.set(cacheKey, uniquePermissions);
    setTimeout(() => {
      this.permissionCache.delete(cacheKey);
    }, 5 * 60 * 1000);

    return {
      userId,
      organizationId,
      userEmail: '', // Would be populated from user data
      roles,
      permissions: uniquePermissions,
      ipAddress: '',
      userAgent: ''
    };
  }

  /**
   * Assign role to user
   */
  async assignRole(
    userId: string,
    roleId: string,
    organizationId: string,
    assignedBy: string,
    expiresAt?: Date
  ): Promise<void> {
    // Check if assignment already exists
    const existingAssignment = await this.em.findOne('UserRole', {
      userId,
      roleId,
      organizationId
    });

    if (existingAssignment) {
      throw new Error('Role already assigned to user');
    }

    // Verify role exists
    const role = await this.em.findOne('Role', { id: roleId });
    if (!role) {
      throw new Error('Role not found');
    }

    const userRole = this.em.create('UserRole', {
      userId,
      roleId,
      organizationId,
      assignedBy,
      assignedAt: new Date(),
      expiresAt
    });

    await this.em.persistAndFlush(userRole);

    // Clear permission cache
    this.permissionCache.delete(`${userId}:${organizationId}`);

    // Log role assignment
    await this.auditLogService.logAction({
      organizationId,
      userId: assignedBy,
      userEmail: '', // Would be populated
      action: 'ROLE_ASSIGNED',
      resource: 'USER_ROLE',
      resourceId: userId,
      details: {
        roleId,
        roleName: role.name,
        targetUserId: userId,
        expiresAt
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'AUTHORIZATION',
      success: true
    });
  }

  /**
   * Remove role from user
   */
  async removeRole(
    userId: string,
    roleId: string,
    organizationId: string,
    removedBy: string
  ): Promise<void> {
    const userRole = await this.em.findOne('UserRole', {
      userId,
      roleId,
      organizationId
    });

    if (!userRole) {
      throw new Error('Role assignment not found');
    }

    await this.em.removeAndFlush(userRole);

    // Clear permission cache
    this.permissionCache.delete(`${userId}:${organizationId}`);

    // Log role removal
    await this.auditLogService.logAction({
      organizationId,
      userId: removedBy,
      userEmail: '', // Would be populated
      action: 'ROLE_REMOVED',
      resource: 'USER_ROLE',
      resourceId: userId,
      details: {
        roleId,
        targetUserId: userId
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'AUTHORIZATION',
      success: true
    });
  }

  /**
   * Create custom role
   */
  async createRole(
    name: string,
    description: string,
    organizationId: string,
    permissionIds: string[],
    createdBy: string
  ): Promise<Role> {
    // Check if role name already exists in organization
    const existingRole = await this.em.findOne('Role', {
      name,
      organizationId
    });

    if (existingRole) {
      throw new Error('Role name already exists in organization');
    }

    // Verify permissions exist
    const permissions = await this.em.find('Permission', {
      id: { $in: permissionIds }
    });

    if (permissions.length !== permissionIds.length) {
      throw new Error('One or more permissions not found');
    }

    const role = this.em.create('Role', {
      id: this.generateId(),
      name,
      description,
      organizationId,
      permissions,
      isSystemRole: false,
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await this.em.persistAndFlush(role);

    // Log role creation
    await this.auditLogService.logAction({
      organizationId,
      userId: createdBy,
      userEmail: '', // Would be populated
      action: 'ROLE_CREATED',
      resource: 'ROLE',
      resourceId: role.id,
      details: {
        roleName: name,
        permissionCount: permissions.length,
        permissions: permissions.map(p => p.name)
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'AUTHORIZATION',
      success: true
    });

    return role;
  }

  /**
   * Get all available permissions
   */
  async getAvailablePermissions(): Promise<Permission[]> {
    return await this.em.find('Permission', {}, {
      orderBy: { category: 'ASC', name: 'ASC' }
    });
  }

  /**
   * Get roles for organization
   */
  async getOrganizationRoles(organizationId: string): Promise<Role[]> {
    return await this.em.find('Role', {
      $or: [
        { organizationId },
        { isSystemRole: true }
      ]
    }, {
      populate: ['permissions'],
      orderBy: { isSystemRole: 'DESC', name: 'ASC' }
    });
  }

  /**
   * Resolve permission patterns to actual permissions
   */
  private async resolvePermissions(permissionPatterns: string[]): Promise<Permission[]> {
    const allPermissions = await this.em.find('Permission', {});
    const resolvedPermissions: Permission[] = [];

    for (const pattern of permissionPatterns) {
      if (pattern === '*') {
        // All permissions
        resolvedPermissions.push(...allPermissions);
      } else if (pattern.endsWith(':*')) {
        // All permissions for a resource
        const resource = pattern.split(':')[0].toUpperCase();
        const resourcePermissions = allPermissions.filter(p => p.resource === resource);
        resolvedPermissions.push(...resourcePermissions);
      } else {
        // Specific permission
        const permission = allPermissions.find(p => p.name === pattern);
        if (permission) {
          resolvedPermissions.push(permission);
        }
      }
    }

    // Remove duplicates
    return resolvedPermissions.filter((permission, index, self) =>
      index === self.findIndex(p => p.id === permission.id)
    );
  }

  private generateId(): string {
    return require('crypto').randomUUID();
  }

  private getClientIpAddress(req: Request): string {
    return (
      req.headers['x-forwarded-for'] as string ||
      req.headers['x-real-ip'] as string ||
      req.connection.remoteAddress ||
      req.socket.remoteAddress ||
      'Unknown'
    ).split(',')[0].trim();
  }
}
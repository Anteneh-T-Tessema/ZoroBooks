import { Entity, PrimaryKey, Property, ManyToOne, Index } from '@mikro-orm/core';
import { v4 } from 'uuid';
import { CustomerPortalAccess } from './CustomerPortalAccess';

@Entity()
@Index({ properties: ['sessionToken'] })
@Index({ properties: ['customerPortalAccess', 'isActive'] })
@Index({ properties: ['expiresAt'] })
export class CustomerPortalSession {
  @PrimaryKey()
  id: string = v4();

  @ManyToOne(() => CustomerPortalAccess)
  customerPortalAccess!: CustomerPortalAccess;

  @Property({ unique: true })
  sessionToken!: string;

  @Property({ unique: true })
  refreshToken!: string;

  @Property()
  isActive: boolean = true;

  @Property()
  ipAddress!: string;

  @Property()
  userAgent!: string;

  @Property()
  expiresAt!: Date;

  @Property()
  refreshExpiresAt!: Date;

  @Property({ nullable: true })
  lastActivityAt?: Date;

  @Property({ type: 'json', nullable: true })
  deviceInfo?: {
    browser: string;
    os: string;
    device: string;
    isMobile: boolean;
  };

  @Property({ type: 'json', nullable: true })
  securityFlags?: {
    isTrustedDevice: boolean;
    requiresMfaVerification: boolean;
    hasElevatedPermissions: boolean;
  };

  @Property()
  createdAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  constructor() {
    this.securityFlags = {
      isTrustedDevice: false,
      requiresMfaVerification: false,
      hasElevatedPermissions: false
    };
  }

  /**
   * Check if session is expired
   */
  isExpired(): boolean {
    return new Date() > this.expiresAt;
  }

  /**
   * Check if refresh token is expired
   */
  isRefreshExpired(): boolean {
    return new Date() > this.refreshExpiresAt;
  }

  /**
   * Update last activity timestamp
   */
  updateActivity(): void {
    this.lastActivityAt = new Date();
  }

  /**
   * Extend session expiry
   */
  extendSession(minutes: number = 30): void {
    this.expiresAt = new Date(Date.now() + minutes * 60 * 1000);
    this.updateActivity();
  }

  /**
   * Invalidate session
   */
  invalidate(): void {
    this.isActive = false;
    this.expiresAt = new Date(); // Set to current time to expire immediately
  }
}
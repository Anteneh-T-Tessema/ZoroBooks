import crypto from 'crypto';
import bcrypt from 'bcrypt';

export interface EncryptionConfig {
  algorithm: string;
  keyLength: number;
  ivLength: number;
  tagLength: number;
  saltRounds: number;
}

export interface EncryptedData {
  encrypted: string;
  iv: string;
  tag?: string;
  algorithm: string;
}

export interface FieldEncryptionMap {
  [fieldName: string]: {
    encrypt: boolean;
    searchable?: boolean;
    algorithm?: string;
  };
}

export class EncryptionService {
  private readonly config: EncryptionConfig;
  private readonly masterKey: Buffer;
  private readonly hmacKey: Buffer;

  constructor() {
    this.config = {
      algorithm: 'aes-256-gcm',
      keyLength: 32,
      ivLength: 16,
      tagLength: 16,
      saltRounds: 12
    };

    // Initialize encryption keys from environment
    const masterKeyHex = process.env.ENCRYPTION_MASTER_KEY;
    const hmacKeyHex = process.env.ENCRYPTION_HMAC_KEY;

    if (!masterKeyHex || !hmacKeyHex) {
      throw new Error('Encryption keys not configured. Set ENCRYPTION_MASTER_KEY and ENCRYPTION_HMAC_KEY environment variables.');
    }

    this.masterKey = Buffer.from(masterKeyHex, 'hex');
    this.hmacKey = Buffer.from(hmacKeyHex, 'hex');

    if (this.masterKey.length !== this.config.keyLength) {
      throw new Error(`Master key must be ${this.config.keyLength} bytes (${this.config.keyLength * 2} hex characters)`);
    }

    if (this.hmacKey.length !== this.config.keyLength) {
      throw new Error(`HMAC key must be ${this.config.keyLength} bytes (${this.config.keyLength * 2} hex characters)`);
    }
  }

  /**
   * Encrypt sensitive data using AES-256-GCM
   */
  encrypt(plaintext: string, additionalData?: string): EncryptedData {
    try {
      const iv = crypto.randomBytes(this.config.ivLength);
      const cipher = crypto.createCipher(this.config.algorithm, this.masterKey);
      
      if (additionalData) {
        cipher.setAAD(Buffer.from(additionalData));
      }

      let encrypted = cipher.update(plaintext, 'utf8', 'hex');
      encrypted += cipher.final('hex');

      const tag = cipher.getAuthTag();

      return {
        encrypted,
        iv: iv.toString('hex'),
        tag: tag.toString('hex'),
        algorithm: this.config.algorithm
      };
    } catch (error) {
      throw new Error(`Encryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Decrypt data encrypted with encrypt()
   */
  decrypt(encryptedData: EncryptedData, additionalData?: string): string {
    try {
      const iv = Buffer.from(encryptedData.iv, 'hex');
      const tag = encryptedData.tag ? Buffer.from(encryptedData.tag, 'hex') : undefined;
      
      const decipher = crypto.createDecipher(encryptedData.algorithm, this.masterKey);
      
      if (tag) {
        decipher.setAuthTag(tag);
      }
      
      if (additionalData) {
        decipher.setAAD(Buffer.from(additionalData));
      }

      let decrypted = decipher.update(encryptedData.encrypted, 'hex', 'utf8');
      decrypted += decipher.final('utf8');

      return decrypted;
    } catch (error) {
      throw new Error(`Decryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Hash passwords using bcrypt
   */
  async hashPassword(password: string): Promise<string> {
    try {
      return await bcrypt.hash(password, this.config.saltRounds);
    } catch (error) {
      throw new Error(`Password hashing failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Verify password against hash
   */
  async verifyPassword(password: string, hash: string): Promise<boolean> {
    try {
      return await bcrypt.compare(password, hash);
    } catch (error) {
      throw new Error(`Password verification failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Create searchable hash for encrypted fields
   */
  createSearchableHash(value: string): string {
    const hmac = crypto.createHmac('sha256', this.hmacKey);
    hmac.update(value.toLowerCase().trim());
    return hmac.digest('hex');
  }

  /**
   * Encrypt sensitive fields in an object
   */
  encryptFields(data: any, fieldMap: FieldEncryptionMap): any {
    if (!data || typeof data !== 'object') {
      return data;
    }

    const result = { ...data };

    for (const [fieldName, config] of Object.entries(fieldMap)) {
      if (config.encrypt && result[fieldName] !== undefined && result[fieldName] !== null) {
        const originalValue = result[fieldName].toString();
        
        // Encrypt the field
        result[fieldName] = this.encrypt(originalValue);

        // Create searchable hash if needed
        if (config.searchable) {
          result[`${fieldName}_hash`] = this.createSearchableHash(originalValue);
        }
      }
    }

    return result;
  }

  /**
   * Decrypt sensitive fields in an object
   */
  decryptFields(data: any, fieldMap: FieldEncryptionMap): any {
    if (!data || typeof data !== 'object') {
      return data;
    }

    const result = { ...data };

    for (const [fieldName, config] of Object.entries(fieldMap)) {
      if (config.encrypt && result[fieldName] && typeof result[fieldName] === 'object') {
        try {
          result[fieldName] = this.decrypt(result[fieldName]);
        } catch (error) {
          console.error(`Failed to decrypt field ${fieldName}:`, error);
          result[fieldName] = '[DECRYPTION_FAILED]';
        }
      }
    }

    return result;
  }

  /**
   * Generate secure random token
   */
  generateSecureToken(length: number = 32): string {
    return crypto.randomBytes(length).toString('hex');
  }

  /**
   * Generate API key with prefix
   */
  generateApiKey(prefix: string = 'ak'): string {
    const randomPart = crypto.randomBytes(24).toString('hex');
    return `${prefix}_${randomPart}`;
  }

  /**
   * Create HMAC signature for data integrity
   */
  createSignature(data: string): string {
    const hmac = crypto.createHmac('sha256', this.hmacKey);
    hmac.update(data);
    return hmac.digest('hex');
  }

  /**
   * Verify HMAC signature
   */
  verifySignature(data: string, signature: string): boolean {
    const expectedSignature = this.createSignature(data);
    return crypto.timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(expectedSignature, 'hex')
    );
  }

  /**
   * Encrypt payment method data
   */
  encryptPaymentMethod(paymentMethod: {
    type: string;
    cardNumber?: string;
    expiryMonth?: number;
    expiryYear?: number;
    cvv?: string;
    bankAccount?: string;
    routingNumber?: string;
  }): any {
    const encrypted = { ...paymentMethod };

    // Encrypt sensitive payment data
    if (encrypted.cardNumber) {
      const fullCardNumber = encrypted.cardNumber;
      encrypted.cardNumber = this.encrypt(fullCardNumber);
      encrypted.last4 = fullCardNumber.slice(-4);
    }

    if (encrypted.cvv) {
      encrypted.cvv = this.encrypt(encrypted.cvv);
    }

    if (encrypted.bankAccount) {
      const fullAccount = encrypted.bankAccount;
      encrypted.bankAccount = this.encrypt(fullAccount);
      encrypted.accountLast4 = fullAccount.slice(-4);
    }

    if (encrypted.routingNumber) {
      encrypted.routingNumber = this.encrypt(encrypted.routingNumber);
    }

    return encrypted;
  }

  /**
   * Decrypt payment method data
   */
  decryptPaymentMethod(encryptedPaymentMethod: any): any {
    const decrypted = { ...encryptedPaymentMethod };

    try {
      if (decrypted.cardNumber && typeof decrypted.cardNumber === 'object') {
        decrypted.cardNumber = this.decrypt(decrypted.cardNumber);
      }

      if (decrypted.cvv && typeof decrypted.cvv === 'object') {
        decrypted.cvv = this.decrypt(decrypted.cvv);
      }

      if (decrypted.bankAccount && typeof decrypted.bankAccount === 'object') {
        decrypted.bankAccount = this.decrypt(decrypted.bankAccount);
      }

      if (decrypted.routingNumber && typeof decrypted.routingNumber === 'object') {
        decrypted.routingNumber = this.decrypt(decrypted.routingNumber);
      }
    } catch (error) {
      console.error('Failed to decrypt payment method:', error);
      throw new Error('Payment method decryption failed');
    }

    return decrypted;
  }

  /**
   * Encrypt customer PII
   */
  encryptCustomerPII(customer: any): any {
    const fieldMap: FieldEncryptionMap = {
      email: { encrypt: true, searchable: true },
      phone: { encrypt: true, searchable: true },
      taxId: { encrypt: true, searchable: false },
      bankAccount: { encrypt: true, searchable: false },
      notes: { encrypt: true, searchable: false }
    };

    return this.encryptFields(customer, fieldMap);
  }

  /**
   * Decrypt customer PII
   */
  decryptCustomerPII(encryptedCustomer: any): any {
    const fieldMap: FieldEncryptionMap = {
      email: { encrypt: true },
      phone: { encrypt: true },
      taxId: { encrypt: true },
      bankAccount: { encrypt: true },
      notes: { encrypt: true }
    };

    return this.decryptFields(encryptedCustomer, fieldMap);
  }

  /**
   * Generate encryption keys for setup
   */
  static generateEncryptionKeys(): {
    masterKey: string;
    hmacKey: string;
  } {
    return {
      masterKey: crypto.randomBytes(32).toString('hex'),
      hmacKey: crypto.randomBytes(32).toString('hex')
    };
  }

  /**
   * Validate encryption configuration
   */
  static validateConfiguration(): {
    valid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    if (!process.env.ENCRYPTION_MASTER_KEY) {
      errors.push('ENCRYPTION_MASTER_KEY environment variable is not set');
    } else if (process.env.ENCRYPTION_MASTER_KEY.length !== 64) {
      errors.push('ENCRYPTION_MASTER_KEY must be 64 hex characters (32 bytes)');
    }

    if (!process.env.ENCRYPTION_HMAC_KEY) {
      errors.push('ENCRYPTION_HMAC_KEY environment variable is not set');
    } else if (process.env.ENCRYPTION_HMAC_KEY.length !== 64) {
      errors.push('ENCRYPTION_HMAC_KEY must be 64 hex characters (32 bytes)');
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Rotate encryption keys (for key rotation procedures)
   */
  async rotateKeys(newMasterKey: string, newHmacKey: string): Promise<void> {
    // In a real implementation, this would:
    // 1. Decrypt all encrypted data with old keys
    // 2. Re-encrypt with new keys
    // 3. Update key storage
    // 4. Verify all data can be decrypted with new keys
    
    throw new Error('Key rotation not implemented - requires careful data migration');
  }

  /**
   * Secure data deletion (overwrite memory)
   */
  secureDelete(sensitiveData: string | Buffer): void {
    if (typeof sensitiveData === 'string') {
      // Overwrite string memory (limited effectiveness in JavaScript)
      for (let i = 0; i < sensitiveData.length; i++) {
        (sensitiveData as any)[i] = '\0';
      }
    } else if (Buffer.isBuffer(sensitiveData)) {
      // Overwrite buffer memory
      sensitiveData.fill(0);
    }
  }
}
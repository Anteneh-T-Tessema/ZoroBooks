import CryptoJS from 'crypto-js';

export class EncryptionUtils {
  private static get ENCRYPTION_KEY(): string {
    return process.env.ENCRYPTION_KEY || 'default-key-change-in-production';
  }
  
  /**
   * Encrypts sensitive data using AES encryption
   * @param data - The data to encrypt
   * @returns Encrypted string
   */
  static encrypt(data: string): string {
    if (!data) {
      throw new Error('Data to encrypt cannot be empty');
    }
    
    try {
      const encrypted = CryptoJS.AES.encrypt(data, this.ENCRYPTION_KEY).toString();
      return encrypted;
    } catch (error) {
      throw new Error(`Encryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Decrypts encrypted data
   * @param encryptedData - The encrypted data to decrypt
   * @returns Decrypted string
   */
  static decrypt(encryptedData: string): string {
    if (!encryptedData) {
      throw new Error('Encrypted data cannot be empty');
    }
    
    try {
      const decrypted = CryptoJS.AES.decrypt(encryptedData, this.ENCRYPTION_KEY);
      const decryptedString = decrypted.toString(CryptoJS.enc.Utf8);
      
      if (!decryptedString) {
        throw new Error('Failed to decrypt data - invalid key or corrupted data');
      }
      
      return decryptedString;
    } catch (error) {
      throw new Error(`Decryption failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Generates a secure random key for encryption
   * @returns Random encryption key
   */
  static generateKey(): string {
    return CryptoJS.lib.WordArray.random(256/8).toString();
  }

  /**
   * Validates that the encryption key is properly configured
   * @returns boolean indicating if encryption is properly configured
   */
  static validateEncryptionSetup(): boolean {
    if (this.ENCRYPTION_KEY === 'default-key-change-in-production') {
      console.warn('WARNING: Using default encryption key. Set ENCRYPTION_KEY environment variable in production.');
      return false;
    }
    
    if (this.ENCRYPTION_KEY.length < 32) {
      console.warn('WARNING: Encryption key should be at least 32 characters long for security.');
      return false;
    }
    
    return true;
  }
}
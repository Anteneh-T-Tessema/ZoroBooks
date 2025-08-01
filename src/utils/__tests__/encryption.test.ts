import { EncryptionUtils } from '../encryption';

describe('EncryptionUtils', () => {
  const testData = 'sensitive-plaid-access-token-12345';
  
  beforeEach(() => {
    // Set a test encryption key
    process.env.ENCRYPTION_KEY = 'test-encryption-key-32-characters-long-for-security';
  });

  afterEach(() => {
    delete process.env.ENCRYPTION_KEY;
  });

  describe('encrypt', () => {
    it('should encrypt data successfully', () => {
      const encrypted = EncryptionUtils.encrypt(testData);
      
      expect(encrypted).toBeDefined();
      expect(encrypted).not.toBe(testData);
      expect(encrypted.length).toBeGreaterThan(0);
    });

    it('should throw error for empty data', () => {
      expect(() => EncryptionUtils.encrypt('')).toThrow('Data to encrypt cannot be empty');
    });

    it('should produce different encrypted values for same input', () => {
      const encrypted1 = EncryptionUtils.encrypt(testData);
      const encrypted2 = EncryptionUtils.encrypt(testData);
      
      // Due to random IV, encrypted values should be different
      expect(encrypted1).not.toBe(encrypted2);
    });
  });

  describe('decrypt', () => {
    it('should decrypt data successfully', () => {
      const encrypted = EncryptionUtils.encrypt(testData);
      const decrypted = EncryptionUtils.decrypt(encrypted);
      
      expect(decrypted).toBe(testData);
    });

    it('should throw error for empty encrypted data', () => {
      expect(() => EncryptionUtils.decrypt('')).toThrow('Encrypted data cannot be empty');
    });

    it('should throw error for invalid encrypted data', () => {
      expect(() => EncryptionUtils.decrypt('invalid-encrypted-data')).toThrow('Decryption failed');
    });
  });

  describe('generateKey', () => {
    it('should generate a random key', () => {
      const key1 = EncryptionUtils.generateKey();
      const key2 = EncryptionUtils.generateKey();
      
      expect(key1).toBeDefined();
      expect(key2).toBeDefined();
      expect(key1).not.toBe(key2);
      expect(key1.length).toBeGreaterThan(0);
    });
  });

  describe('validateEncryptionSetup', () => {
    it('should return false for default key', () => {
      process.env.ENCRYPTION_KEY = 'default-key-change-in-production';
      
      const isValid = EncryptionUtils.validateEncryptionSetup();
      
      expect(isValid).toBe(false);
    });

    it('should return false for short key', () => {
      process.env.ENCRYPTION_KEY = 'short-key';
      
      const isValid = EncryptionUtils.validateEncryptionSetup();
      
      expect(isValid).toBe(false);
    });

    it('should return true for proper key', () => {
      process.env.ENCRYPTION_KEY = 'this-is-a-proper-encryption-key-that-is-definitely-longer-than-32-characters';
      
      const isValid = EncryptionUtils.validateEncryptionSetup();
      
      expect(isValid).toBe(true);
    });
  });

  describe('round-trip encryption', () => {
    it('should maintain data integrity through encrypt/decrypt cycle', () => {
      const testCases = [
        'simple-string',
        'string with spaces and special chars !@#$%^&*()',
        'very-long-string-that-contains-multiple-words-and-should-be-encrypted-and-decrypted-properly',
        '12345',
        'plaid_access_token_abcdef123456789'
      ];

      testCases.forEach(testCase => {
        const encrypted = EncryptionUtils.encrypt(testCase);
        const decrypted = EncryptionUtils.decrypt(encrypted);
        
        expect(decrypted).toBe(testCase);
      });
    });
  });
});
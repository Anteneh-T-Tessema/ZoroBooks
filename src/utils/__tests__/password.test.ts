import bcrypt from 'bcrypt';
import { PasswordUtils } from '../password';

// Mock bcrypt
jest.mock('bcrypt', () => ({
  hash: jest.fn(),
  compare: jest.fn()
}));

const mockedBcrypt = require('bcrypt');

describe('PasswordUtils', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('hashPassword', () => {
    it('should hash password with correct salt rounds', async () => {
      const password = 'testPassword123!';
      const hashedPassword = 'hashedPassword';

      mockedBcrypt.hash.mockResolvedValue(hashedPassword);

      const result = await PasswordUtils.hashPassword(password);

      expect(mockedBcrypt.hash).toHaveBeenCalledWith(password, 12);
      expect(result).toBe(hashedPassword);
    });

    it('should throw error when hashing fails', async () => {
      const password = 'testPassword123!';

      mockedBcrypt.hash.mockRejectedValue(new Error('Hashing failed'));

      await expect(PasswordUtils.hashPassword(password)).rejects.toThrow('Failed to hash password');
    });
  });

  describe('verifyPassword', () => {
    it('should return true for correct password', async () => {
      const password = 'testPassword123!';
      const hash = 'hashedPassword';

      mockedBcrypt.compare.mockResolvedValue(true);

      const result = await PasswordUtils.verifyPassword(password, hash);

      expect(mockedBcrypt.compare).toHaveBeenCalledWith(password, hash);
      expect(result).toBe(true);
    });

    it('should return false for incorrect password', async () => {
      const password = 'wrongPassword';
      const hash = 'hashedPassword';

      mockedBcrypt.compare.mockResolvedValue(false);

      const result = await PasswordUtils.verifyPassword(password, hash);

      expect(mockedBcrypt.compare).toHaveBeenCalledWith(password, hash);
      expect(result).toBe(false);
    });

    it('should throw error when verification fails', async () => {
      const password = 'testPassword123!';
      const hash = 'hashedPassword';

      mockedBcrypt.compare.mockRejectedValue(new Error('Verification failed'));

      await expect(PasswordUtils.verifyPassword(password, hash)).rejects.toThrow('Failed to verify password');
    });
  });

  describe('validatePasswordStrength', () => {
    it('should validate strong password', () => {
      const strongPassword = 'StrongPass123!';

      const result = PasswordUtils.validatePasswordStrength(strongPassword);

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject password that is too short', () => {
      const shortPassword = 'Short1!';

      const result = PasswordUtils.validatePasswordStrength(shortPassword);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Password must be at least 8 characters long');
    });

    it('should reject password without uppercase letter', () => {
      const password = 'lowercase123!';

      const result = PasswordUtils.validatePasswordStrength(password);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Password must contain at least one uppercase letter');
    });

    it('should reject password without lowercase letter', () => {
      const password = 'UPPERCASE123!';

      const result = PasswordUtils.validatePasswordStrength(password);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Password must contain at least one lowercase letter');
    });

    it('should reject password without number', () => {
      const password = 'NoNumbers!';

      const result = PasswordUtils.validatePasswordStrength(password);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Password must contain at least one number');
    });

    it('should reject password without special character', () => {
      const password = 'NoSpecialChar123';

      const result = PasswordUtils.validatePasswordStrength(password);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Password must contain at least one special character');
    });

    it('should return multiple errors for weak password', () => {
      const weakPassword = 'weak';

      const result = PasswordUtils.validatePasswordStrength(weakPassword);

      expect(result.isValid).toBe(false);
      expect(result.errors).toHaveLength(4); // Missing: length, uppercase, number, special char
    });
  });
});
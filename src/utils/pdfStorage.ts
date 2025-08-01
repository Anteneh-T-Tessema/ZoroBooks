import * as fs from 'fs/promises';
import * as path from 'path';
import { logger, LogCategory, LogLevel } from './logger';

export interface PdfStorageConfig {
  baseDir: string;
  maxFileSize: number; // in bytes
  allowedFormats: string[];
  retentionDays: number;
}

export interface StoredPdfInfo {
  filePath: string;
  fileName: string;
  fileSize: number;
  createdAt: Date;
  url: string;
}

export class PdfStorageManager {
  private config: PdfStorageConfig;

  constructor(config?: Partial<PdfStorageConfig>) {
    this.config = {
      baseDir: path.join(process.cwd(), 'uploads', 'pdfs'),
      maxFileSize: 50 * 1024 * 1024, // 50MB
      allowedFormats: ['.pdf'],
      retentionDays: 90, // 3 months
      ...config
    };
  }

  /**
   * Initialize storage directory
   */
  async initialize(): Promise<void> {
    try {
      await fs.access(this.config.baseDir);
    } catch {
      await fs.mkdir(this.config.baseDir, { recursive: true });
      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'PDF storage directory created', {
        path: this.config.baseDir
      });
    }
  }

  /**
   * Store PDF buffer to file system
   */
  async storePdf(
    pdfBuffer: Buffer,
    fileName: string,
    organizationId?: string
  ): Promise<StoredPdfInfo> {
    await this.initialize();

    // Validate file size
    if (pdfBuffer.length > this.config.maxFileSize) {
      throw new Error(`PDF file size exceeds maximum allowed size of ${this.config.maxFileSize} bytes`);
    }

    // Validate file format
    const ext = path.extname(fileName).toLowerCase();
    if (!this.config.allowedFormats.includes(ext)) {
      throw new Error(`File format ${ext} is not allowed`);
    }

    // Create organization-specific subdirectory if provided
    let storageDir = this.config.baseDir;
    if (organizationId) {
      storageDir = path.join(this.config.baseDir, organizationId);
      try {
        await fs.access(storageDir);
      } catch {
        await fs.mkdir(storageDir, { recursive: true });
      }
    }

    // Generate unique filename if file already exists
    let finalFileName = fileName;
    let counter = 1;
    const nameWithoutExt = path.parse(fileName).name;
    const extension = path.parse(fileName).ext;

    while (await this.fileExists(path.join(storageDir, finalFileName))) {
      finalFileName = `${nameWithoutExt}_${counter}${extension}`;
      counter++;
    }

    const filePath = path.join(storageDir, finalFileName);

    // Write file
    await fs.writeFile(filePath, pdfBuffer);

    // Generate URL
    const relativePath = path.relative(this.config.baseDir, filePath);
    const url = `/uploads/pdfs/${relativePath.replace(/\\/g, '/')}`;

    const storedInfo: StoredPdfInfo = {
      filePath,
      fileName: finalFileName,
      fileSize: pdfBuffer.length,
      createdAt: new Date(),
      url
    };

    logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'PDF stored successfully', {
      fileName: finalFileName,
      fileSize: pdfBuffer.length,
      organizationId
    });

    return storedInfo;
  }

  /**
   * Retrieve PDF from storage
   */
  async retrievePdf(filePath: string): Promise<Buffer> {
    try {
      const fullPath = path.isAbsolute(filePath) ? filePath : path.join(this.config.baseDir, filePath);
      return await fs.readFile(fullPath);
    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF retrieval failed', {
        filePath,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw new Error('PDF file not found or inaccessible');
    }
  }

  /**
   * Delete PDF from storage
   */
  async deletePdf(filePath: string): Promise<void> {
    try {
      const fullPath = path.isAbsolute(filePath) ? filePath : path.join(this.config.baseDir, filePath);
      await fs.unlink(fullPath);
      
      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'PDF deleted successfully', {
        filePath
      });
    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF deletion failed', {
        filePath,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw new Error('Failed to delete PDF file');
    }
  }

  /**
   * Check if file exists
   */
  private async fileExists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get file info
   */
  async getFileInfo(filePath: string): Promise<{ size: number; createdAt: Date; modifiedAt: Date }> {
    try {
      const fullPath = path.isAbsolute(filePath) ? filePath : path.join(this.config.baseDir, filePath);
      const stats = await fs.stat(fullPath);
      
      return {
        size: stats.size,
        createdAt: stats.birthtime,
        modifiedAt: stats.mtime
      };
    } catch (error) {
      throw new Error('Failed to get file information');
    }
  }

  /**
   * Clean up old PDF files based on retention policy
   */
  async cleanupOldFiles(): Promise<{ deletedCount: number; freedSpace: number }> {
    let deletedCount = 0;
    let freedSpace = 0;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - this.config.retentionDays);

    try {
      const files = await this.getAllPdfFiles();
      
      for (const file of files) {
        try {
          const stats = await fs.stat(file);
          if (stats.birthtime < cutoffDate) {
            freedSpace += stats.size;
            await fs.unlink(file);
            deletedCount++;
          }
        } catch (error) {
          // Skip files that can't be processed
          continue;
        }
      }

      logger.log(LogCategory.SYSTEM, LogLevel.INFO, 'PDF cleanup completed', {
        deletedCount,
        freedSpace,
        retentionDays: this.config.retentionDays
      });

      return { deletedCount, freedSpace };
    } catch (error) {
      logger.log(LogCategory.SYSTEM, LogLevel.ERROR, 'PDF cleanup failed', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw new Error('Failed to cleanup old PDF files');
    }
  }

  /**
   * Get all PDF files recursively
   */
  private async getAllPdfFiles(dir?: string): Promise<string[]> {
    const searchDir = dir || this.config.baseDir;
    const files: string[] = [];

    try {
      const entries = await fs.readdir(searchDir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(searchDir, entry.name);
        
        if (entry.isDirectory()) {
          const subFiles = await this.getAllPdfFiles(fullPath);
          files.push(...subFiles);
        } else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.pdf') {
          files.push(fullPath);
        }
      }
    } catch (error) {
      // Directory might not exist or be inaccessible
    }

    return files;
  }

  /**
   * Get storage statistics
   */
  async getStorageStats(): Promise<{
    totalFiles: number;
    totalSize: number;
    oldestFile: Date | null;
    newestFile: Date | null;
    averageFileSize: number;
  }> {
    const files = await this.getAllPdfFiles();
    let totalSize = 0;
    let oldestFile: Date | null = null;
    let newestFile: Date | null = null;

    for (const file of files) {
      try {
        const stats = await fs.stat(file);
        totalSize += stats.size;

        if (!oldestFile || stats.birthtime < oldestFile) {
          oldestFile = stats.birthtime;
        }
        if (!newestFile || stats.birthtime > newestFile) {
          newestFile = stats.birthtime;
        }
      } catch (error) {
        // Skip files that can't be processed
        continue;
      }
    }

    return {
      totalFiles: files.length,
      totalSize,
      oldestFile,
      newestFile,
      averageFileSize: files.length > 0 ? totalSize / files.length : 0
    };
  }

  /**
   * Validate PDF buffer
   */
  validatePdfBuffer(buffer: Buffer): boolean {
    // Check PDF header
    const pdfHeader = buffer.toString('ascii', 0, 4);
    return pdfHeader === '%PDF';
  }

  /**
   * Generate secure filename
   */
  generateSecureFileName(prefix: string, extension: string = '.pdf'): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 15);
    return `${prefix}-${timestamp}-${random}${extension}`;
  }
}

// Export singleton instance
export const pdfStorage = new PdfStorageManager();
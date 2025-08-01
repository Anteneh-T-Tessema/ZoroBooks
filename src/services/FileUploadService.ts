import { EntityManager } from '@mikro-orm/core';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import * as sharp from 'sharp';
import { AuditLogService } from './AuditLogService';

export interface FileUploadConfig {
  maxFileSize: number; // in bytes
  allowedMimeTypes: string[];
  uploadPath: string;
  thumbnailPath: string;
  compressedPath: string;
  enableCompression: boolean;
  enableThumbnails: boolean;
  compressionQuality: number;
  thumbnailSize: { width: number; height: number };
}

export interface UploadedFile {
  id: string;
  originalName: string;
  fileName: string;
  filePath: string;
  fileSize: number;
  mimeType: string;
  checksum: string;
  thumbnailPath?: string;
  compressedPath?: string;
  metadata: FileMetadata;
}

export interface FileMetadata {
  width?: number;
  height?: number;
  format?: string;
  colorSpace?: string;
  hasAlpha?: boolean;
  density?: number;
  orientation?: number;
  quality?: number;
  uploadedAt: Date;
  uploadedBy: string;
  ipAddress?: string;
  userAgent?: string;
}

export interface FileValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  metadata?: FileMetadata;
}

export class FileUploadService {
  private auditLogService: AuditLogService;
  private config: FileUploadConfig;

  constructor(private em: EntityManager, config?: Partial<FileUploadConfig>) {
    this.auditLogService = new AuditLogService(em);
    this.config = {
      maxFileSize: 10 * 1024 * 1024, // 10MB default
      allowedMimeTypes: [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/gif',
        'image/webp',
        'image/bmp',
        'image/tiff',
        'application/pdf'
      ],
      uploadPath: 'uploads/receipts',
      thumbnailPath: 'uploads/receipts/thumbnails',
      compressedPath: 'uploads/receipts/compressed',
      enableCompression: true,
      enableThumbnails: true,
      compressionQuality: 80,
      thumbnailSize: { width: 300, height: 300 },
      ...config
    };
  }

  async uploadFile(
    fileBuffer: Buffer,
    originalName: string,
    mimeType: string,
    organizationId: string,
    uploadedBy: string,
    metadata?: Partial<FileMetadata>
  ): Promise<UploadedFile> {
    // Validate file
    const validation = await this.validateFile(fileBuffer, originalName, mimeType);
    if (!validation.isValid) {
      throw new Error(`File validation failed: ${validation.errors.join(', ')}`);
    }

    // Generate unique filename
    const fileId = this.generateFileId();
    const fileExtension = this.getFileExtension(originalName, mimeType);
    const fileName = `${fileId}${fileExtension}`;

    // Ensure upload directories exist
    await this.ensureDirectoriesExist();

    // Calculate file checksum
    const checksum = this.calculateChecksum(fileBuffer);

    // Check for duplicate files
    const existingFile = await this.findDuplicateFile(checksum, organizationId);
    if (existingFile) {
      throw new Error('Duplicate file detected. This file has already been uploaded.');
    }

    // Save original file
    const filePath = path.join(this.config.uploadPath, fileName);
    await fs.writeFile(filePath, fileBuffer);

    // Extract image metadata
    const imageMetadata = await this.extractImageMetadata(fileBuffer, mimeType);

    // Create thumbnail if enabled and file is an image
    let thumbnailPath: string | undefined;
    if (this.config.enableThumbnails && this.isImage(mimeType)) {
      thumbnailPath = await this.createThumbnail(fileBuffer, fileName);
    }

    // Create compressed version if enabled and file is an image
    let compressedPath: string | undefined;
    if (this.config.enableCompression && this.isImage(mimeType)) {
      compressedPath = await this.createCompressedVersion(fileBuffer, fileName);
    }

    const uploadedFile: UploadedFile = {
      id: fileId,
      originalName,
      fileName,
      filePath,
      fileSize: fileBuffer.length,
      mimeType,
      checksum,
      thumbnailPath,
      compressedPath,
      metadata: {
        ...imageMetadata,
        uploadedAt: new Date(),
        uploadedBy,
        ...metadata
      }
    };

    // Log file upload
    await this.auditLogService.logAction({
      organizationId,
      userId: uploadedBy,
      userEmail: '',
      action: 'FILE_UPLOADED',
      resource: 'FILE',
      resourceId: fileId,
      details: {
        originalName,
        fileName,
        fileSize: fileBuffer.length,
        mimeType,
        checksum,
        hasThumbnail: !!thumbnailPath,
        hasCompressed: !!compressedPath
      },
      ipAddress: metadata?.ipAddress || 'UNKNOWN',
      userAgent: metadata?.userAgent || 'UNKNOWN',
      severity: 'LOW',
      category: 'DATA_MODIFICATION',
      success: true
    });

    return uploadedFile;
  }

  async validateFile(
    fileBuffer: Buffer,
    originalName: string,
    mimeType: string
  ): Promise<FileValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check file size
    if (fileBuffer.length > this.config.maxFileSize) {
      errors.push(`File size ${fileBuffer.length} exceeds maximum allowed size of ${this.config.maxFileSize} bytes`);
    }

    // Check MIME type
    if (!this.config.allowedMimeTypes.includes(mimeType)) {
      errors.push(`File type ${mimeType} is not allowed. Allowed types: ${this.config.allowedMimeTypes.join(', ')}`);
    }

    // Check file extension matches MIME type
    const extension = this.getFileExtension(originalName, mimeType);
    if (!this.isValidExtensionForMimeType(extension, mimeType)) {
      warnings.push(`File extension ${extension} may not match MIME type ${mimeType}`);
    }

    // Validate image files
    if (this.isImage(mimeType)) {
      try {
        const imageMetadata = await this.extractImageMetadata(fileBuffer, mimeType);
        
        // Check minimum dimensions
        if (imageMetadata.width && imageMetadata.height) {
          if (imageMetadata.width < 100 || imageMetadata.height < 100) {
            warnings.push('Image dimensions are very small, OCR accuracy may be reduced');
          }
          
          if (imageMetadata.width > 4000 || imageMetadata.height > 4000) {
            warnings.push('Image dimensions are very large, processing may be slower');
          }
        }

        // Check image quality indicators
        if (imageMetadata.quality && imageMetadata.quality < 50) {
          warnings.push('Image quality appears to be low, OCR accuracy may be reduced');
        }

      } catch (error) {
        errors.push('Unable to process image file - file may be corrupted');
      }
    }

    // Check for potentially malicious files
    if (this.containsSuspiciousContent(fileBuffer)) {
      errors.push('File contains suspicious content and cannot be uploaded');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings
    };
  }

  async deleteFile(
    fileId: string,
    organizationId: string,
    deletedBy: string
  ): Promise<void> {
    // Find file record (this would be in a database in real implementation)
    const filePath = path.join(this.config.uploadPath, `${fileId}.*`);
    
    try {
      // Delete original file
      const files = await fs.readdir(this.config.uploadPath);
      const matchingFiles = files.filter(file => file.startsWith(fileId));
      
      for (const file of matchingFiles) {
        await fs.unlink(path.join(this.config.uploadPath, file));
      }

      // Delete thumbnail if exists
      try {
        const thumbnailFiles = await fs.readdir(this.config.thumbnailPath);
        const matchingThumbnails = thumbnailFiles.filter(file => file.startsWith(fileId));
        for (const file of matchingThumbnails) {
          await fs.unlink(path.join(this.config.thumbnailPath, file));
        }
      } catch (error) {
        // Thumbnail directory may not exist
      }

      // Delete compressed version if exists
      try {
        const compressedFiles = await fs.readdir(this.config.compressedPath);
        const matchingCompressed = compressedFiles.filter(file => file.startsWith(fileId));
        for (const file of matchingCompressed) {
          await fs.unlink(path.join(this.config.compressedPath, file));
        }
      } catch (error) {
        // Compressed directory may not exist
      }

      // Log file deletion
      await this.auditLogService.logAction({
        organizationId,
        userId: deletedBy,
        userEmail: '',
        action: 'FILE_DELETED',
        resource: 'FILE',
        resourceId: fileId,
        details: {
          deletedFiles: matchingFiles.length
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'DATA_MODIFICATION',
        success: true
      });

    } catch (error) {
      throw new Error(`Failed to delete file ${fileId}: ${error.message}`);
    }
  }

  async getFileUrl(fileId: string, type: 'original' | 'thumbnail' | 'compressed' = 'original'): Promise<string> {
    let basePath: string;
    
    switch (type) {
      case 'thumbnail':
        basePath = this.config.thumbnailPath;
        break;
      case 'compressed':
        basePath = this.config.compressedPath;
        break;
      default:
        basePath = this.config.uploadPath;
    }

    // In a real implementation, this would return a signed URL for cloud storage
    // or a proper web-accessible URL
    return `/api/files/${type}/${fileId}`;
  }

  async optimizeImageForMobile(fileBuffer: Buffer, mimeType: string): Promise<Buffer> {
    if (!this.isImage(mimeType)) {
      return fileBuffer;
    }

    try {
      return await sharp(fileBuffer)
        .resize(1200, 1200, { 
          fit: 'inside',
          withoutEnlargement: true 
        })
        .jpeg({ 
          quality: 85,
          progressive: true 
        })
        .toBuffer();
    } catch (error) {
      // If optimization fails, return original
      return fileBuffer;
    }
  }

  async extractImageMetadata(fileBuffer: Buffer, mimeType: string): Promise<Partial<FileMetadata>> {
    if (!this.isImage(mimeType)) {
      return {};
    }

    try {
      const metadata = await sharp(fileBuffer).metadata();
      
      return {
        width: metadata.width,
        height: metadata.height,
        format: metadata.format,
        colorSpace: metadata.space,
        hasAlpha: metadata.hasAlpha,
        density: metadata.density,
        orientation: metadata.orientation
      };
    } catch (error) {
      return {};
    }
  }

  private async createThumbnail(fileBuffer: Buffer, fileName: string): Promise<string> {
    const thumbnailFileName = `thumb_${fileName}`;
    const thumbnailPath = path.join(this.config.thumbnailPath, thumbnailFileName);

    const thumbnailBuffer = await sharp(fileBuffer)
      .resize(this.config.thumbnailSize.width, this.config.thumbnailSize.height, {
        fit: 'inside',
        withoutEnlargement: true
      })
      .jpeg({ quality: 80 })
      .toBuffer();

    await fs.writeFile(thumbnailPath, thumbnailBuffer);
    return thumbnailPath;
  }

  private async createCompressedVersion(fileBuffer: Buffer, fileName: string): Promise<string> {
    const compressedFileName = `compressed_${fileName}`;
    const compressedPath = path.join(this.config.compressedPath, compressedFileName);

    const compressedBuffer = await sharp(fileBuffer)
      .jpeg({ 
        quality: this.config.compressionQuality,
        progressive: true 
      })
      .toBuffer();

    await fs.writeFile(compressedPath, compressedBuffer);
    return compressedPath;
  }

  private async ensureDirectoriesExist(): Promise<void> {
    const directories = [
      this.config.uploadPath,
      this.config.thumbnailPath,
      this.config.compressedPath
    ];

    for (const dir of directories) {
      try {
        await fs.access(dir);
      } catch {
        await fs.mkdir(dir, { recursive: true });
      }
    }
  }

  private calculateChecksum(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  private async findDuplicateFile(checksum: string, organizationId: string): Promise<any> {
    // In a real implementation, this would query the database for existing files with the same checksum
    // For now, return null (no duplicates found)
    return null;
  }

  private isImage(mimeType: string): boolean {
    return mimeType.startsWith('image/');
  }

  private getFileExtension(originalName: string, mimeType: string): string {
    // First try to get extension from filename
    const nameExtension = path.extname(originalName).toLowerCase();
    if (nameExtension) {
      return nameExtension;
    }

    // Fallback to MIME type mapping
    const mimeToExtension: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/gif': '.gif',
      'image/webp': '.webp',
      'image/bmp': '.bmp',
      'image/tiff': '.tiff',
      'application/pdf': '.pdf'
    };

    return mimeToExtension[mimeType] || '.bin';
  }

  private isValidExtensionForMimeType(extension: string, mimeType: string): boolean {
    const validCombinations: Record<string, string[]> = {
      '.jpg': ['image/jpeg', 'image/jpg'],
      '.jpeg': ['image/jpeg', 'image/jpg'],
      '.png': ['image/png'],
      '.gif': ['image/gif'],
      '.webp': ['image/webp'],
      '.bmp': ['image/bmp'],
      '.tiff': ['image/tiff'],
      '.pdf': ['application/pdf']
    };

    const validMimeTypes = validCombinations[extension.toLowerCase()];
    return validMimeTypes ? validMimeTypes.includes(mimeType) : false;
  }

  private containsSuspiciousContent(buffer: Buffer): boolean {
    // Basic check for suspicious patterns
    const suspiciousPatterns = [
      Buffer.from('<?php'),
      Buffer.from('<script'),
      Buffer.from('javascript:'),
      Buffer.from('vbscript:')
    ];

    const bufferStart = buffer.slice(0, 1024); // Check first 1KB
    
    return suspiciousPatterns.some(pattern => 
      bufferStart.indexOf(pattern) !== -1
    );
  }

  private generateFileId(): string {
    return crypto.randomBytes(16).toString('hex');
  }
}
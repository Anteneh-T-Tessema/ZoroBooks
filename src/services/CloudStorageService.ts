import { EntityManager } from '@mikro-orm/core';
import * as AWS from 'aws-sdk';
import { AuditLogService } from './AuditLogService';

export interface CloudStorageConfig {
  provider: 'AWS_S3' | 'GOOGLE_CLOUD' | 'AZURE_BLOB';
  region: string;
  bucket: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  endpoint?: string;
  enableEncryption: boolean;
  enableVersioning: boolean;
  storageClass: 'STANDARD' | 'REDUCED_REDUNDANCY' | 'GLACIER' | 'DEEP_ARCHIVE';
  cdnDomain?: string;
}

export interface UploadOptions {
  contentType: string;
  metadata?: Record<string, string>;
  tags?: Record<string, string>;
  cacheControl?: string;
  expires?: Date;
  acl?: 'private' | 'public-read' | 'public-read-write';
}

export interface SignedUrlOptions {
  expiresIn: number; // seconds
  operation: 'getObject' | 'putObject' | 'deleteObject';
  contentType?: string;
}

export class CloudStorageService {
  private s3: AWS.S3;
  private auditLogService: AuditLogService;
  private config: CloudStorageConfig;

  constructor(private em: EntityManager, config: CloudStorageConfig) {
    this.config = config;
    this.auditLogService = new AuditLogService(em);

    if (config.provider === 'AWS_S3') {
      this.s3 = new AWS.S3({
        region: config.region,
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
        endpoint: config.endpoint,
        s3ForcePathStyle: !!config.endpoint // Required for MinIO and other S3-compatible services
      });
    }
  }

  async uploadFile(
    key: string,
    buffer: Buffer,
    options: UploadOptions,
    organizationId: string,
    uploadedBy: string
  ): Promise<{
    key: string;
    url: string;
    etag: string;
    versionId?: string;
    size: number;
  }> {
    try {
      const uploadParams: AWS.S3.PutObjectRequest = {
        Bucket: this.config.bucket,
        Key: key,
        Body: buffer,
        ContentType: options.contentType,
        Metadata: options.metadata || {},
        TagSet: options.tags ? this.formatTags(options.tags) : undefined,
        CacheControl: options.cacheControl,
        Expires: options.expires,
        ACL: options.acl || 'private',
        StorageClass: this.config.storageClass
      };

      // Add server-side encryption if enabled
      if (this.config.enableEncryption) {
        uploadParams.ServerSideEncryption = 'AES256';
      }

      const result = await this.s3.upload(uploadParams).promise();

      // Log successful upload
      await this.auditLogService.logAction({
        organizationId,
        userId: uploadedBy,
        userEmail: '',
        action: 'CLOUD_FILE_UPLOADED',
        resource: 'CLOUD_FILE',
        resourceId: key,
        details: {
          bucket: this.config.bucket,
          key,
          size: buffer.length,
          contentType: options.contentType,
          storageClass: this.config.storageClass,
          encrypted: this.config.enableEncryption,
          etag: result.ETag,
          versionId: result.VersionId
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'DATA_MODIFICATION',
        success: true
      });

      return {
        key,
        url: result.Location,
        etag: result.ETag!,
        versionId: result.VersionId,
        size: buffer.length
      };

    } catch (error) {
      // Log failed upload
      await this.auditLogService.logAction({
        organizationId,
        userId: uploadedBy,
        userEmail: '',
        action: 'CLOUD_FILE_UPLOAD_FAILED',
        resource: 'CLOUD_FILE',
        resourceId: key,
        details: {
          bucket: this.config.bucket,
          key,
          size: buffer.length,
          error: error.message
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'DATA_MODIFICATION',
        success: false
      });

      throw new Error(`Failed to upload file to cloud storage: ${error.message}`);
    }
  }

  async downloadFile(
    key: string,
    organizationId: string,
    accessedBy: string
  ): Promise<{
    buffer: Buffer;
    contentType: string;
    metadata: Record<string, string>;
    lastModified: Date;
    etag: string;
  }> {
    try {
      const params: AWS.S3.GetObjectRequest = {
        Bucket: this.config.bucket,
        Key: key
      };

      const result = await this.s3.getObject(params).promise();

      // Log file access
      await this.auditLogService.logAction({
        organizationId,
        userId: accessedBy,
        userEmail: '',
        action: 'CLOUD_FILE_ACCESSED',
        resource: 'CLOUD_FILE',
        resourceId: key,
        details: {
          bucket: this.config.bucket,
          key,
          contentType: result.ContentType,
          size: result.ContentLength
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'DATA_ACCESS',
        success: true
      });

      return {
        buffer: result.Body as Buffer,
        contentType: result.ContentType || 'application/octet-stream',
        metadata: result.Metadata || {},
        lastModified: result.LastModified || new Date(),
        etag: result.ETag || ''
      };

    } catch (error) {
      throw new Error(`Failed to download file from cloud storage: ${error.message}`);
    }
  }

  async deleteFile(
    key: string,
    organizationId: string,
    deletedBy: string,
    versionId?: string
  ): Promise<void> {
    try {
      const params: AWS.S3.DeleteObjectRequest = {
        Bucket: this.config.bucket,
        Key: key,
        VersionId: versionId
      };

      await this.s3.deleteObject(params).promise();

      // Log file deletion
      await this.auditLogService.logAction({
        organizationId,
        userId: deletedBy,
        userEmail: '',
        action: 'CLOUD_FILE_DELETED',
        resource: 'CLOUD_FILE',
        resourceId: key,
        details: {
          bucket: this.config.bucket,
          key,
          versionId
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'MEDIUM',
        category: 'DATA_MODIFICATION',
        success: true
      });

    } catch (error) {
      throw new Error(`Failed to delete file from cloud storage: ${error.message}`);
    }
  }

  async generateSignedUrl(
    key: string,
    options: SignedUrlOptions,
    organizationId: string,
    requestedBy: string
  ): Promise<string> {
    try {
      const params: any = {
        Bucket: this.config.bucket,
        Key: key,
        Expires: options.expiresIn
      };

      if (options.contentType) {
        params.ContentType = options.contentType;
      }

      const url = await this.s3.getSignedUrlPromise(options.operation, params);

      // Log signed URL generation
      await this.auditLogService.logAction({
        organizationId,
        userId: requestedBy,
        userEmail: '',
        action: 'SIGNED_URL_GENERATED',
        resource: 'CLOUD_FILE',
        resourceId: key,
        details: {
          bucket: this.config.bucket,
          key,
          operation: options.operation,
          expiresIn: options.expiresIn
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'DATA_ACCESS',
        success: true
      });

      return url;

    } catch (error) {
      throw new Error(`Failed to generate signed URL: ${error.message}`);
    }
  }

  async copyFile(
    sourceKey: string,
    destinationKey: string,
    organizationId: string,
    copiedBy: string
  ): Promise<void> {
    try {
      const params: AWS.S3.CopyObjectRequest = {
        Bucket: this.config.bucket,
        CopySource: `${this.config.bucket}/${sourceKey}`,
        Key: destinationKey
      };

      await this.s3.copyObject(params).promise();

      // Log file copy
      await this.auditLogService.logAction({
        organizationId,
        userId: copiedBy,
        userEmail: '',
        action: 'CLOUD_FILE_COPIED',
        resource: 'CLOUD_FILE',
        resourceId: destinationKey,
        details: {
          bucket: this.config.bucket,
          sourceKey,
          destinationKey
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'LOW',
        category: 'DATA_MODIFICATION',
        success: true
      });

    } catch (error) {
      throw new Error(`Failed to copy file in cloud storage: ${error.message}`);
    }
  }

  async listFiles(
    prefix: string,
    maxKeys: number = 1000
  ): Promise<Array<{
    key: string;
    size: number;
    lastModified: Date;
    etag: string;
    storageClass: string;
  }>> {
    try {
      const params: AWS.S3.ListObjectsV2Request = {
        Bucket: this.config.bucket,
        Prefix: prefix,
        MaxKeys: maxKeys
      };

      const result = await this.s3.listObjectsV2(params).promise();

      return (result.Contents || []).map(object => ({
        key: object.Key!,
        size: object.Size!,
        lastModified: object.LastModified!,
        etag: object.ETag!,
        storageClass: object.StorageClass || 'STANDARD'
      }));

    } catch (error) {
      throw new Error(`Failed to list files in cloud storage: ${error.message}`);
    }
  }

  async getFileMetadata(key: string): Promise<{
    contentType: string;
    contentLength: number;
    lastModified: Date;
    etag: string;
    metadata: Record<string, string>;
    versionId?: string;
  }> {
    try {
      const params: AWS.S3.HeadObjectRequest = {
        Bucket: this.config.bucket,
        Key: key
      };

      const result = await this.s3.headObject(params).promise();

      return {
        contentType: result.ContentType || 'application/octet-stream',
        contentLength: result.ContentLength || 0,
        lastModified: result.LastModified || new Date(),
        etag: result.ETag || '',
        metadata: result.Metadata || {},
        versionId: result.VersionId
      };

    } catch (error) {
      throw new Error(`Failed to get file metadata: ${error.message}`);
    }
  }

  async createMultipartUpload(
    key: string,
    contentType: string,
    metadata?: Record<string, string>
  ): Promise<string> {
    try {
      const params: AWS.S3.CreateMultipartUploadRequest = {
        Bucket: this.config.bucket,
        Key: key,
        ContentType: contentType,
        Metadata: metadata
      };

      if (this.config.enableEncryption) {
        params.ServerSideEncryption = 'AES256';
      }

      const result = await this.s3.createMultipartUpload(params).promise();
      return result.UploadId!;

    } catch (error) {
      throw new Error(`Failed to create multipart upload: ${error.message}`);
    }
  }

  async uploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    buffer: Buffer
  ): Promise<string> {
    try {
      const params: AWS.S3.UploadPartRequest = {
        Bucket: this.config.bucket,
        Key: key,
        UploadId: uploadId,
        PartNumber: partNumber,
        Body: buffer
      };

      const result = await this.s3.uploadPart(params).promise();
      return result.ETag!;

    } catch (error) {
      throw new Error(`Failed to upload part: ${error.message}`);
    }
  }

  async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: Array<{ ETag: string; PartNumber: number }>
  ): Promise<string> {
    try {
      const params: AWS.S3.CompleteMultipartUploadRequest = {
        Bucket: this.config.bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: {
          Parts: parts
        }
      };

      const result = await this.s3.completeMultipartUpload(params).promise();
      return result.Location!;

    } catch (error) {
      throw new Error(`Failed to complete multipart upload: ${error.message}`);
    }
  }

  async abortMultipartUpload(key: string, uploadId: string): Promise<void> {
    try {
      const params: AWS.S3.AbortMultipartUploadRequest = {
        Bucket: this.config.bucket,
        Key: key,
        UploadId: uploadId
      };

      await this.s3.abortMultipartUpload(params).promise();

    } catch (error) {
      throw new Error(`Failed to abort multipart upload: ${error.message}`);
    }
  }

  getCdnUrl(key: string): string {
    if (this.config.cdnDomain) {
      return `https://${this.config.cdnDomain}/${key}`;
    }
    return `https://${this.config.bucket}.s3.${this.config.region}.amazonaws.com/${key}`;
  }

  private formatTags(tags: Record<string, string>): AWS.S3.TagSet {
    return Object.entries(tags).map(([Key, Value]) => ({ Key, Value }));
  }
}
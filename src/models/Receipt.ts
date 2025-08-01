import { Entity, PrimaryKey, Property, ManyToOne, Index, Enum } from '@mikro-orm/core';
import { Organization } from './Organization';
import { User } from './User';
import { Expense } from './Expense';

export enum ReceiptStatus {
  UPLOADED = 'UPLOADED',
  PROCESSING = 'PROCESSING',
  PROCESSED = 'PROCESSED',
  FAILED = 'FAILED',
  VERIFIED = 'VERIFIED'
}

export enum ReceiptType {
  PAPER = 'PAPER',
  DIGITAL = 'DIGITAL',
  EMAIL = 'EMAIL',
  MOBILE_CAPTURE = 'MOBILE_CAPTURE'
}

@Entity()
@Index({ properties: ['organizationId', 'expenseId'] })
@Index({ properties: ['organizationId', 'uploadedBy'] })
@Index({ properties: ['organizationId', 'status'] })
@Index({ properties: ['organizationId', 'uploadedAt'] })
export class Receipt {
  @PrimaryKey()
  id!: string;

  @Property()
  @Index()
  organizationId!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  @Index()
  expenseId!: string;

  @ManyToOne(() => Expense)
  expense!: Expense;

  @Property()
  @Index()
  uploadedBy!: string;

  @ManyToOne(() => User)
  uploader!: User;

  @Property()
  fileName!: string;

  @Property()
  originalFileName!: string;

  @Property()
  filePath!: string;

  @Property()
  fileSize!: number;

  @Property()
  mimeType!: string;

  @Enum(() => ReceiptType)
  type!: ReceiptType;

  @Enum(() => ReceiptStatus)
  @Index()
  status: ReceiptStatus = ReceiptStatus.UPLOADED;

  @Property({ type: 'json', nullable: true })
  ocrData?: {
    confidence: number;
    extractedText: string;
    extractedFields: {
      merchantName?: string;
      amount?: number;
      currency?: string;
      date?: Date;
      taxAmount?: number;
      totalAmount?: number;
      paymentMethod?: string;
      receiptNumber?: string;
      address?: string;
      phone?: string;
      email?: string;
      items?: Array<{
        description: string;
        quantity?: number;
        unitPrice?: number;
        totalPrice?: number;
      }>;
    };
    processingTime: number;
    ocrProvider: string;
    rawResponse?: any;
  };

  @Property({ type: 'json', nullable: true })
  imageMetadata?: {
    width: number;
    height: number;
    format: string;
    colorSpace: string;
    hasAlpha: boolean;
    density?: number;
    orientation?: number;
    quality?: number;
  };

  @Property({ nullable: true })
  thumbnailPath?: string;

  @Property({ nullable: true })
  compressedPath?: string;

  @Property({ type: 'json', nullable: true })
  duplicateAnalysis?: {
    isDuplicate: boolean;
    confidence: number;
    similarReceiptIds: string[];
    comparisonMethod: 'IMAGE_HASH' | 'OCR_CONTENT' | 'METADATA';
    analysisDate: Date;
  };

  @Property({ type: 'json', nullable: true })
  validationResults?: {
    isValid: boolean;
    issues: Array<{
      type: 'BLURRY' | 'INCOMPLETE' | 'DAMAGED' | 'WRONG_FORMAT' | 'TOO_SMALL';
      severity: 'LOW' | 'MEDIUM' | 'HIGH';
      description: string;
    }>;
    qualityScore: number;
    recommendations: string[];
  };

  @Property({ nullable: true })
  processedAt?: Date;

  @Property({ nullable: true })
  verifiedAt?: Date;

  @Property({ nullable: true })
  verifiedBy?: string;

  @Property({ type: 'text', nullable: true })
  notes?: string;

  @Property({ type: 'json', default: '{}' })
  customFields: Record<string, any> = {};

  @Property()
  uploadedAt: Date = new Date();

  @Property({ onUpdate: () => new Date() })
  updatedAt: Date = new Date();

  constructor() {
    this.id = this.generateId();
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }

  // Helper methods
  isProcessed(): boolean {
    return this.status === ReceiptStatus.PROCESSED || this.status === ReceiptStatus.VERIFIED;
  }

  hasOcrData(): boolean {
    return !!this.ocrData && this.ocrData.confidence > 0;
  }

  getExtractedAmount(): number | null {
    return this.ocrData?.extractedFields?.amount || this.ocrData?.extractedFields?.totalAmount || null;
  }

  getExtractedMerchant(): string | null {
    return this.ocrData?.extractedFields?.merchantName || null;
  }

  getExtractedDate(): Date | null {
    return this.ocrData?.extractedFields?.date || null;
  }

  isPotentialDuplicate(): boolean {
    return this.duplicateAnalysis?.isDuplicate === true;
  }

  getQualityScore(): number {
    return this.validationResults?.qualityScore || 0;
  }

  hasQualityIssues(): boolean {
    return (this.validationResults?.issues?.length || 0) > 0;
  }

  getHighSeverityIssues(): Array<any> {
    return this.validationResults?.issues?.filter(issue => issue.severity === 'HIGH') || [];
  }
}
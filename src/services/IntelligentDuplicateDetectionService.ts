import { EntityManager } from '@mikro-orm/core';
import { Receipt } from '../models/Receipt';
import { Expense } from '../models/Expense';
import { AuditLogService } from './AuditLogService';
import * as crypto from 'crypto';

export interface DuplicateDetectionConfig {
  enableImageHashing: boolean;
  enableContentAnalysis: boolean;
  enableMetadataComparison: boolean;
  enableTemporalAnalysis: boolean;
  confidenceThreshold: number;
  timeWindowHours: number;
  amountTolerancePercent: number;
  textSimilarityThreshold: number;
}

export interface DuplicateCandidate {
  candidateId: string;
  candidateType: 'EXPENSE' | 'RECEIPT';
  similarityScore: number;
  confidence: number;
  matchingFactors: Array<{
    factor: 'AMOUNT' | 'DATE' | 'MERCHANT' | 'IMAGE_HASH' | 'OCR_CONTENT' | 'METADATA' | 'LOCATION' | 'PAYMENT_METHOD';
    similarity: number;
    weight: number;
    description: string;
  }>;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  recommendation: 'IGNORE' | 'FLAG' | 'BLOCK' | 'MANUAL_REVIEW';
}

export interface DuplicateDetectionResult {
  isDuplicate: boolean;
  overallConfidence: number;
  candidates: DuplicateCandidate[];
  detectionMethods: string[];
  processingTime: number;
  metadata: {
    totalCandidatesAnalyzed: number;
    highConfidenceCandidates: number;
    detectionAlgorithmsUsed: string[];
    performanceMetrics: {
      imageHashingTime?: number;
      contentAnalysisTime?: number;
      metadataComparisonTime?: number;
      temporalAnalysisTime?: number;
    };
  };
}

export interface ExpenseFingerprint {
  id: string;
  expenseId: string;
  organizationId: string;
  amountHash: string;
  merchantHash: string;
  dateHash: string;
  descriptionHash: string;
  combinedHash: string;
  imageHashes: string[];
  ocrContentHash?: string;
  metadataSignature: string;
  temporalSignature: string;
  locationSignature?: string;
  createdAt: Date;
}

export interface DuplicateCluster {
  id: string;
  organizationId: string;
  masterExpenseId: string;
  duplicateExpenseIds: string[];
  clusterConfidence: number;
  detectionMethod: string;
  status: 'ACTIVE' | 'RESOLVED' | 'FALSE_POSITIVE';
  resolvedBy?: string;
  resolvedAt?: Date;
  resolutionNotes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export class IntelligentDuplicateDetectionService {
  private auditLogService: AuditLogService;
  private fingerprintCache: Map<string, ExpenseFingerprint[]> = new Map();
  private config: DuplicateDetectionConfig;

  constructor(private em: EntityManager, config?: Partial<DuplicateDetectionConfig>) {
    this.auditLogService = new AuditLogService(em);
    this.config = {
      enableImageHashing: true,
      enableContentAnalysis: true,
      enableMetadataComparison: true,
      enableTemporalAnalysis: true,
      confidenceThreshold: 80,
      timeWindowHours: 72, // 3 days
      amountTolerancePercent: 2, // 2% tolerance
      textSimilarityThreshold: 0.85,
      ...config
    };
  }

  async detectDuplicates(
    expense: Expense,
    receipts: Receipt[] = []
  ): Promise<DuplicateDetectionResult> {
    const startTime = Date.now();
    const detectionMethods: string[] = [];
    const candidates: DuplicateCandidate[] = [];
    const performanceMetrics: any = {};

    try {
      // Generate fingerprint for the current expense
      const fingerprint = await this.generateExpenseFingerprint(expense, receipts);

      // Method 1: Exact hash matching (fastest)
      if (this.config.enableMetadataComparison) {
        const hashStartTime = Date.now();
        const hashCandidates = await this.findHashMatches(fingerprint);
        performanceMetrics.metadataComparisonTime = Date.now() - hashStartTime;
        
        if (hashCandidates.length > 0) {
          detectionMethods.push('HASH_MATCHING');
          candidates.push(...hashCandidates);
        }
      }

      // Method 2: Image hash comparison
      if (this.config.enableImageHashing && receipts.length > 0) {
        const imageStartTime = Date.now();
        const imageCandidates = await this.findImageHashMatches(fingerprint, receipts);
        performanceMetrics.imageHashingTime = Date.now() - imageStartTime;
        
        if (imageCandidates.length > 0) {
          detectionMethods.push('IMAGE_HASHING');
          candidates.push(...imageCandidates);
        }
      }

      // Method 3: Content similarity analysis
      if (this.config.enableContentAnalysis) {
        const contentStartTime = Date.now();
        const contentCandidates = await this.findContentSimilarities(expense, receipts);
        performanceMetrics.contentAnalysisTime = Date.now() - contentStartTime;
        
        if (contentCandidates.length > 0) {
          detectionMethods.push('CONTENT_ANALYSIS');
          candidates.push(...contentCandidates);
        }
      }

      // Method 4: Temporal pattern analysis
      if (this.config.enableTemporalAnalysis) {
        const temporalStartTime = Date.now();
        const temporalCandidates = await this.findTemporalPatterns(expense);
        performanceMetrics.temporalAnalysisTime = Date.now() - temporalStartTime;
        
        if (temporalCandidates.length > 0) {
          detectionMethods.push('TEMPORAL_ANALYSIS');
          candidates.push(...temporalCandidates);
        }
      }

      // Deduplicate and rank candidates
      const uniqueCandidates = this.deduplicateAndRankCandidates(candidates);
      
      // Calculate overall confidence
      const overallConfidence = this.calculateOverallConfidence(uniqueCandidates);
      const isDuplicate = overallConfidence >= this.config.confidenceThreshold;

      // Store fingerprint for future comparisons
      await this.storeFingerprint(fingerprint);

      const processingTime = Date.now() - startTime;

      const result: DuplicateDetectionResult = {
        isDuplicate,
        overallConfidence,
        candidates: uniqueCandidates,
        detectionMethods,
        processingTime,
        metadata: {
          totalCandidatesAnalyzed: candidates.length,
          highConfidenceCandidates: uniqueCandidates.filter(c => c.confidence >= 80).length,
          detectionAlgorithmsUsed: detectionMethods,
          performanceMetrics
        }
      };

      // Log duplicate detection
      await this.auditLogService.logAction({
        organizationId: expense.organizationId,
        userId: 'system',
        userEmail: '',
        action: 'DUPLICATE_DETECTION_COMPLETED',
        resource: 'EXPENSE',
        resourceId: expense.id,
        details: {
          isDuplicate,
          confidence: overallConfidence,
          candidatesFound: uniqueCandidates.length,
          detectionMethods,
          processingTime
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: isDuplicate ? 'HIGH' : 'LOW',
        category: 'DUPLICATE_DETECTION',
        success: true
      });

      return result;

    } catch (error) {
      // Log detection failure
      await this.auditLogService.logAction({
        organizationId: expense.organizationId,
        userId: 'system',
        userEmail: '',
        action: 'DUPLICATE_DETECTION_FAILED',
        resource: 'EXPENSE',
        resourceId: expense.id,
        details: {
          error: error.message,
          processingTime: Date.now() - startTime
        },
        ipAddress: 'SYSTEM',
        userAgent: 'SYSTEM',
        severity: 'HIGH',
        category: 'DUPLICATE_DETECTION',
        success: false
      });

      throw error;
    }
  }

  async createDuplicateCluster(
    masterExpenseId: string,
    duplicateExpenseIds: string[],
    organizationId: string,
    detectionMethod: string,
    confidence: number
  ): Promise<DuplicateCluster> {
    const cluster: DuplicateCluster = {
      id: this.generateId(),
      organizationId,
      masterExpenseId,
      duplicateExpenseIds,
      clusterConfidence: confidence,
      detectionMethod,
      status: 'ACTIVE',
      createdAt: new Date(),
      updatedAt: new Date()
    };

    // Store cluster (in production, this would be in database)
    console.log('Created duplicate cluster:', cluster);

    // Log cluster creation
    await this.auditLogService.logAction({
      organizationId,
      userId: 'system',
      userEmail: '',
      action: 'DUPLICATE_CLUSTER_CREATED',
      resource: 'DUPLICATE_CLUSTER',
      resourceId: cluster.id,
      details: {
        masterExpenseId,
        duplicateCount: duplicateExpenseIds.length,
        confidence,
        detectionMethod
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DUPLICATE_DETECTION',
      success: true
    });

    return cluster;
  }

  async resolveDuplicateCluster(
    clusterId: string,
    resolution: 'MERGE' | 'KEEP_SEPARATE' | 'FALSE_POSITIVE',
    resolvedBy: string,
    notes?: string
  ): Promise<void> {
    // In production, this would update the database
    console.log(`Resolving cluster ${clusterId} as ${resolution} by ${resolvedBy}`);

    // Log cluster resolution
    await this.auditLogService.logAction({
      organizationId: 'system', // Would get from cluster
      userId: resolvedBy,
      userEmail: '',
      action: 'DUPLICATE_CLUSTER_RESOLVED',
      resource: 'DUPLICATE_CLUSTER',
      resourceId: clusterId,
      details: {
        resolution,
        notes
      },
      ipAddress: 'SYSTEM',
      userAgent: 'SYSTEM',
      severity: 'MEDIUM',
      category: 'DUPLICATE_DETECTION',
      success: true
    });
  }

  async getDuplicateInsights(
    organizationId: string,
    timeframe: 'week' | 'month' | 'quarter' = 'month'
  ): Promise<{
    detectionStats: {
      totalExpensesScanned: number;
      duplicatesDetected: number;
      falsePositiveRate: number;
      averageConfidence: number;
    };
    methodPerformance: Array<{
      method: string;
      accuracy: number;
      speed: number;
      usage: number;
    }>;
    commonPatterns: Array<{
      pattern: string;
      frequency: number;
      description: string;
    }>;
    recommendations: Array<{
      area: string;
      suggestion: string;
      impact: 'LOW' | 'MEDIUM' | 'HIGH';
    }>;
  }> {
    // Mock implementation - in production, this would analyze real data
    return {
      detectionStats: {
        totalExpensesScanned: 1250,
        duplicatesDetected: 47,
        falsePositiveRate: 0.08,
        averageConfidence: 87.3
      },
      methodPerformance: [
        { method: 'HASH_MATCHING', accuracy: 0.95, speed: 12, usage: 0.85 },
        { method: 'IMAGE_HASHING', accuracy: 0.88, speed: 145, usage: 0.62 },
        { method: 'CONTENT_ANALYSIS', accuracy: 0.82, speed: 89, usage: 0.73 },
        { method: 'TEMPORAL_ANALYSIS', accuracy: 0.79, speed: 34, usage: 0.91 }
      ],
      commonPatterns: [
        {
          pattern: 'Same receipt uploaded multiple times',
          frequency: 23,
          description: 'Users accidentally uploading the same receipt image'
        },
        {
          pattern: 'Manual entry after receipt upload',
          frequency: 15,
          description: 'Users creating manual expense after uploading receipt'
        },
        {
          pattern: 'Split expenses entered as duplicates',
          frequency: 9,
          description: 'Split transactions being entered as separate full amounts'
        }
      ],
      recommendations: [
        {
          area: 'User Experience',
          suggestion: 'Add upload confirmation dialog to prevent accidental duplicates',
          impact: 'HIGH'
        },
        {
          area: 'Detection Accuracy',
          suggestion: 'Improve temporal analysis for split transaction detection',
          impact: 'MEDIUM'
        },
        {
          area: 'Performance',
          suggestion: 'Optimize image hashing algorithm for faster processing',
          impact: 'MEDIUM'
        }
      ]
    };
  }

  private async generateExpenseFingerprint(
    expense: Expense,
    receipts: Receipt[]
  ): Promise<ExpenseFingerprint> {
    const amountHash = this.hashValue(expense.baseAmount.toString());
    const merchantHash = this.hashValue(expense.merchantName || '');
    const dateHash = this.hashValue(expense.expenseDate.toISOString().split('T')[0]);
    const descriptionHash = this.hashValue(expense.description || '');
    
    // Generate image hashes for receipts
    const imageHashes = await Promise.all(
      receipts.map(receipt => this.generateImageHash(receipt))
    );

    // Generate OCR content hash if available
    const ocrContent = receipts
      .map(r => r.ocrData?.extractedText || '')
      .join(' ')
      .trim();
    const ocrContentHash = ocrContent ? this.hashValue(ocrContent) : undefined;

    // Create metadata signature
    const metadataSignature = this.createMetadataSignature(expense);
    
    // Create temporal signature
    const temporalSignature = this.createTemporalSignature(expense);
    
    // Create location signature if available
    const locationSignature = expense.location ? this.hashValue(expense.location) : undefined;

    // Combined hash for quick exact matching
    const combinedHash = this.hashValue([
      amountHash,
      merchantHash,
      dateHash,
      descriptionHash
    ].join('|'));

    return {
      id: this.generateId(),
      expenseId: expense.id,
      organizationId: expense.organizationId,
      amountHash,
      merchantHash,
      dateHash,
      descriptionHash,
      combinedHash,
      imageHashes: imageHashes.filter(hash => hash !== null) as string[],
      ocrContentHash,
      metadataSignature,
      temporalSignature,
      locationSignature,
      createdAt: new Date()
    };
  }

  private async findHashMatches(fingerprint: ExpenseFingerprint): Promise<DuplicateCandidate[]> {
    const candidates: DuplicateCandidate[] = [];
    
    // Get cached fingerprints for the organization
    const orgFingerprints = this.fingerprintCache.get(fingerprint.organizationId) || [];
    
    for (const existingFingerprint of orgFingerprints) {
      if (existingFingerprint.expenseId === fingerprint.expenseId) continue;
      
      const matchingFactors = [];
      let totalSimilarity = 0;
      let totalWeight = 0;

      // Exact hash matches
      if (existingFingerprint.combinedHash === fingerprint.combinedHash) {
        matchingFactors.push({
          factor: 'METADATA' as const,
          similarity: 1.0,
          weight: 0.4,
          description: 'Exact metadata match (amount, merchant, date, description)'
        });
        totalSimilarity += 1.0 * 0.4;
        totalWeight += 0.4;
      } else {
        // Individual component matches
        if (existingFingerprint.amountHash === fingerprint.amountHash) {
          matchingFactors.push({
            factor: 'AMOUNT' as const,
            similarity: 1.0,
            weight: 0.25,
            description: 'Exact amount match'
          });
          totalSimilarity += 1.0 * 0.25;
          totalWeight += 0.25;
        }

        if (existingFingerprint.merchantHash === fingerprint.merchantHash) {
          matchingFactors.push({
            factor: 'MERCHANT' as const,
            similarity: 1.0,
            weight: 0.2,
            description: 'Exact merchant match'
          });
          totalSimilarity += 1.0 * 0.2;
          totalWeight += 0.2;
        }

        if (existingFingerprint.dateHash === fingerprint.dateHash) {
          matchingFactors.push({
            factor: 'DATE' as const,
            similarity: 1.0,
            weight: 0.15,
            description: 'Exact date match'
          });
          totalSimilarity += 1.0 * 0.15;
          totalWeight += 0.15;
        }
      }

      // OCR content match
      if (existingFingerprint.ocrContentHash && fingerprint.ocrContentHash &&
          existingFingerprint.ocrContentHash === fingerprint.ocrContentHash) {
        matchingFactors.push({
          factor: 'OCR_CONTENT' as const,
          similarity: 1.0,
          weight: 0.3,
          description: 'Exact OCR content match'
        });
        totalSimilarity += 1.0 * 0.3;
        totalWeight += 0.3;
      }

      if (matchingFactors.length > 0 && totalWeight > 0) {
        const similarityScore = totalSimilarity / totalWeight;
        const confidence = similarityScore * 100;
        
        candidates.push({
          candidateId: existingFingerprint.expenseId,
          candidateType: 'EXPENSE',
          similarityScore,
          confidence,
          matchingFactors,
          riskLevel: this.calculateRiskLevel(confidence),
          recommendation: this.getRecommendation(confidence)
        });
      }
    }

    return candidates.filter(c => c.confidence >= 50); // Only return candidates with >50% confidence
  }

  private async findImageHashMatches(
    fingerprint: ExpenseFingerprint,
    receipts: Receipt[]
  ): Promise<DuplicateCandidate[]> {
    const candidates: DuplicateCandidate[] = [];
    
    if (fingerprint.imageHashes.length === 0) return candidates;

    // Get cached fingerprints for the organization
    const orgFingerprints = this.fingerprintCache.get(fingerprint.organizationId) || [];
    
    for (const existingFingerprint of orgFingerprints) {
      if (existingFingerprint.expenseId === fingerprint.expenseId) continue;
      if (existingFingerprint.imageHashes.length === 0) continue;
      
      // Compare image hashes
      const imageMatches = this.compareImageHashes(
        fingerprint.imageHashes,
        existingFingerprint.imageHashes
      );
      
      if (imageMatches.maxSimilarity > 0.8) {
        const matchingFactors = [{
          factor: 'IMAGE_HASH' as const,
          similarity: imageMatches.maxSimilarity,
          weight: 0.6,
          description: `Image similarity: ${(imageMatches.maxSimilarity * 100).toFixed(1)}%`
        }];

        const confidence = imageMatches.maxSimilarity * 100;
        
        candidates.push({
          candidateId: existingFingerprint.expenseId,
          candidateType: 'EXPENSE',
          similarityScore: imageMatches.maxSimilarity,
          confidence,
          matchingFactors,
          riskLevel: this.calculateRiskLevel(confidence),
          recommendation: this.getRecommendation(confidence)
        });
      }
    }

    return candidates;
  }

  private async findContentSimilarities(
    expense: Expense,
    receipts: Receipt[]
  ): Promise<DuplicateCandidate[]> {
    const candidates: DuplicateCandidate[] = [];
    
    // Find expenses within time window
    const timeWindow = new Date(expense.expenseDate);
    timeWindow.setHours(timeWindow.getHours() - this.config.timeWindowHours);
    
    const similarExpenses = await this.em.find(Expense, {
      organizationId: expense.organizationId,
      expenseDate: { $gte: timeWindow, $lte: new Date(expense.expenseDate.getTime() + (this.config.timeWindowHours * 60 * 60 * 1000)) },
      id: { $ne: expense.id }
    });

    for (const similarExpense of similarExpenses) {
      const matchingFactors = [];
      let totalSimilarity = 0;
      let totalWeight = 0;

      // Amount similarity (with tolerance)
      const amountSimilarity = this.calculateAmountSimilarity(
        expense.baseAmount,
        similarExpense.baseAmount
      );
      if (amountSimilarity > 0.8) {
        matchingFactors.push({
          factor: 'AMOUNT' as const,
          similarity: amountSimilarity,
          weight: 0.3,
          description: `Amount similarity: ${(amountSimilarity * 100).toFixed(1)}%`
        });
        totalSimilarity += amountSimilarity * 0.3;
        totalWeight += 0.3;
      }

      // Merchant similarity
      if (expense.merchantName && similarExpense.merchantName) {
        const merchantSimilarity = this.calculateTextSimilarity(
          expense.merchantName,
          similarExpense.merchantName
        );
        if (merchantSimilarity > this.config.textSimilarityThreshold) {
          matchingFactors.push({
            factor: 'MERCHANT' as const,
            similarity: merchantSimilarity,
            weight: 0.25,
            description: `Merchant similarity: ${(merchantSimilarity * 100).toFixed(1)}%`
          });
          totalSimilarity += merchantSimilarity * 0.25;
          totalWeight += 0.25;
        }
      }

      // Description similarity
      if (expense.description && similarExpense.description) {
        const descriptionSimilarity = this.calculateTextSimilarity(
          expense.description,
          similarExpense.description
        );
        if (descriptionSimilarity > this.config.textSimilarityThreshold) {
          matchingFactors.push({
            factor: 'OCR_CONTENT' as const,
            similarity: descriptionSimilarity,
            weight: 0.2,
            description: `Description similarity: ${(descriptionSimilarity * 100).toFixed(1)}%`
          });
          totalSimilarity += descriptionSimilarity * 0.2;
          totalWeight += 0.2;
        }
      }

      // Payment method match
      if (expense.paymentMethod === similarExpense.paymentMethod) {
        matchingFactors.push({
          factor: 'PAYMENT_METHOD' as const,
          similarity: 1.0,
          weight: 0.1,
          description: 'Same payment method'
        });
        totalSimilarity += 1.0 * 0.1;
        totalWeight += 0.1;
      }

      // Location similarity
      if (expense.location && similarExpense.location) {
        const locationSimilarity = this.calculateTextSimilarity(
          expense.location,
          similarExpense.location
        );
        if (locationSimilarity > 0.8) {
          matchingFactors.push({
            factor: 'LOCATION' as const,
            similarity: locationSimilarity,
            weight: 0.15,
            description: `Location similarity: ${(locationSimilarity * 100).toFixed(1)}%`
          });
          totalSimilarity += locationSimilarity * 0.15;
          totalWeight += 0.15;
        }
      }

      if (matchingFactors.length > 0 && totalWeight > 0) {
        const similarityScore = totalSimilarity / totalWeight;
        const confidence = similarityScore * 100;
        
        if (confidence >= 60) {
          candidates.push({
            candidateId: similarExpense.id,
            candidateType: 'EXPENSE',
            similarityScore,
            confidence,
            matchingFactors,
            riskLevel: this.calculateRiskLevel(confidence),
            recommendation: this.getRecommendation(confidence)
          });
        }
      }
    }

    return candidates;
  }

  private async findTemporalPatterns(expense: Expense): Promise<DuplicateCandidate[]> {
    const candidates: DuplicateCandidate[] = [];
    
    // Look for expenses submitted very close in time (potential double-submission)
    const timeBuffer = 5 * 60 * 1000; // 5 minutes
    const startTime = new Date(expense.createdAt.getTime() - timeBuffer);
    const endTime = new Date(expense.createdAt.getTime() + timeBuffer);
    
    const temporalExpenses = await this.em.find(Expense, {
      organizationId: expense.organizationId,
      employeeId: expense.employeeId,
      createdAt: { $gte: startTime, $lte: endTime },
      id: { $ne: expense.id }
    });

    for (const temporalExpense of temporalExpenses) {
      // Check if amounts are similar (could be same expense entered twice)
      const amountSimilarity = this.calculateAmountSimilarity(
        expense.baseAmount,
        temporalExpense.baseAmount
      );
      
      if (amountSimilarity > 0.9) {
        const timeDiff = Math.abs(expense.createdAt.getTime() - temporalExpense.createdAt.getTime());
        const temporalSimilarity = Math.max(0, 1 - (timeDiff / timeBuffer));
        
        const matchingFactors = [
          {
            factor: 'AMOUNT' as const,
            similarity: amountSimilarity,
            weight: 0.4,
            description: `Similar amount (${(amountSimilarity * 100).toFixed(1)}%)`
          },
          {
            factor: 'DATE' as const,
            similarity: temporalSimilarity,
            weight: 0.6,
            description: `Submitted within ${Math.round(timeDiff / 1000)} seconds`
          }
        ];

        const confidence = (amountSimilarity * 0.4 + temporalSimilarity * 0.6) * 100;
        
        candidates.push({
          candidateId: temporalExpense.id,
          candidateType: 'EXPENSE',
          similarityScore: confidence / 100,
          confidence,
          matchingFactors,
          riskLevel: this.calculateRiskLevel(confidence),
          recommendation: this.getRecommendation(confidence)
        });
      }
    }

    return candidates;
  }

  private deduplicateAndRankCandidates(candidates: DuplicateCandidate[]): DuplicateCandidate[] {
    // Group candidates by ID and keep the highest confidence one
    const candidateMap = new Map<string, DuplicateCandidate>();
    
    candidates.forEach(candidate => {
      const existing = candidateMap.get(candidate.candidateId);
      if (!existing || candidate.confidence > existing.confidence) {
        candidateMap.set(candidate.candidateId, candidate);
      }
    });

    // Sort by confidence descending
    return Array.from(candidateMap.values())
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 10); // Limit to top 10 candidates
  }

  private calculateOverallConfidence(candidates: DuplicateCandidate[]): number {
    if (candidates.length === 0) return 0;
    
    // Use the highest confidence candidate as the primary indicator
    const maxConfidence = Math.max(...candidates.map(c => c.confidence));
    
    // Boost confidence if multiple candidates exist
    const confidenceBoost = Math.min(10, candidates.length * 2);
    
    return Math.min(100, maxConfidence + confidenceBoost);
  }

  private async storeFingerprint(fingerprint: ExpenseFingerprint): Promise<void> {
    // Store in cache (in production, this would be in database)
    const orgFingerprints = this.fingerprintCache.get(fingerprint.organizationId) || [];
    orgFingerprints.push(fingerprint);
    
    // Keep only recent fingerprints (last 1000 per organization)
    if (orgFingerprints.length > 1000) {
      orgFingerprints.splice(0, orgFingerprints.length - 1000);
    }
    
    this.fingerprintCache.set(fingerprint.organizationId, orgFingerprints);
  }

  private async generateImageHash(receipt: Receipt): Promise<string | null> {
    // In production, this would use a proper image hashing library like pHash
    if (!receipt.imageUrl) return null;
    
    // Mock implementation - generate hash based on image URL and metadata
    const hashInput = [
      receipt.imageUrl,
      receipt.fileSize?.toString() || '',
      receipt.mimeType || ''
    ].join('|');
    
    return this.hashValue(hashInput);
  }

  private compareImageHashes(hashes1: string[], hashes2: string[]): {
    maxSimilarity: number;
    matchingPairs: Array<{ hash1: string; hash2: string; similarity: number }>;
  } {
    let maxSimilarity = 0;
    const matchingPairs = [];
    
    for (const hash1 of hashes1) {
      for (const hash2 of hashes2) {
        // In production, this would use Hamming distance for perceptual hashes
        const similarity = hash1 === hash2 ? 1.0 : this.calculateHashSimilarity(hash1, hash2);
        
        if (similarity > maxSimilarity) {
          maxSimilarity = similarity;
        }
        
        if (similarity > 0.8) {
          matchingPairs.push({ hash1, hash2, similarity });
        }
      }
    }
    
    return { maxSimilarity, matchingPairs };
  }

  private calculateAmountSimilarity(amount1: number, amount2: number): number {
    const diff = Math.abs(amount1 - amount2);
    const avg = (amount1 + amount2) / 2;
    const percentDiff = (diff / avg) * 100;
    
    if (percentDiff <= this.config.amountTolerancePercent) {
      return 1.0;
    }
    
    // Gradual decrease in similarity as difference increases
    return Math.max(0, 1 - (percentDiff / 100));
  }

  private calculateTextSimilarity(text1: string, text2: string): number {
    if (!text1 || !text2) return 0;
    
    const normalized1 = text1.toLowerCase().trim();
    const normalized2 = text2.toLowerCase().trim();
    
    if (normalized1 === normalized2) return 1.0;
    
    // Use Jaccard similarity for text comparison
    const tokens1 = new Set(normalized1.split(/\s+/));
    const tokens2 = new Set(normalized2.split(/\s+/));
    
    const intersection = new Set([...tokens1].filter(x => tokens2.has(x)));
    const union = new Set([...tokens1, ...tokens2]);
    
    return intersection.size / union.size;
  }

  private calculateHashSimilarity(hash1: string, hash2: string): number {
    if (hash1 === hash2) return 1.0;
    
    // Simple character-based similarity (in production, use proper hash distance)
    let matches = 0;
    const minLength = Math.min(hash1.length, hash2.length);
    
    for (let i = 0; i < minLength; i++) {
      if (hash1[i] === hash2[i]) matches++;
    }
    
    return matches / Math.max(hash1.length, hash2.length);
  }

  private createMetadataSignature(expense: Expense): string {
    const metadata = [
      expense.baseAmount.toString(),
      expense.merchantName || '',
      expense.description || '',
      expense.paymentMethod || '',
      expense.location || '',
      expense.expenseDate.toISOString().split('T')[0]
    ];
    
    return this.hashValue(metadata.join('|'));
  }

  private createTemporalSignature(expense: Expense): string {
    const temporal = [
      expense.expenseDate.getHours().toString(),
      expense.expenseDate.getDay().toString(),
      expense.createdAt.toISOString().split('T')[0]
    ];
    
    return this.hashValue(temporal.join('|'));
  }

  private calculateRiskLevel(confidence: number): 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' {
    if (confidence >= 95) return 'CRITICAL';
    if (confidence >= 85) return 'HIGH';
    if (confidence >= 70) return 'MEDIUM';
    return 'LOW';
  }

  private getRecommendation(confidence: number): 'IGNORE' | 'FLAG' | 'BLOCK' | 'MANUAL_REVIEW' {
    if (confidence >= 95) return 'BLOCK';
    if (confidence >= 85) return 'MANUAL_REVIEW';
    if (confidence >= 70) return 'FLAG';
    return 'IGNORE';
  }

  private hashValue(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}
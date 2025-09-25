import { Queue, Worker, Job, QueueEvents } from 'bullmq';
import { redisClientFactory } from '../config/redisClientFactory';
import { 
  initializeQueueConnection, 
  getQueueConnection, 
  createQueueOrFallback,
  InProcessQueue 
} from '../config/queueConnection';

// Job types for different analysis tasks
export enum JobType {
  IMAGE_ANALYSIS = 'image_analysis',
  VISION_SEARCH = 'vision_search',
  WAYBACK_SEARCH = 'wayback_search',
  METADATA_COLLECTION = 'metadata_collection',
  SCORING_CALCULATION = 'scoring_calculation',
  BATCH_PROCESSING = 'batch_processing',
}

// Job data interfaces
export interface ImageAnalysisJobData {
  queryId: string;
  filePath?: string;
  imageUrl?: string;
  pHash?: string;
  metadata?: any;
}

export interface ProviderSearchJobData {
  queryId: string;
  provider: 'vision' | 'bing' | 'tineye';
  imageBase64: string;
  pHash: string;
  retry?: number;
}

export interface MetadataJobData {
  queryId: string;
  candidateId: string;
  url: string;
  useHeadless?: boolean;
}

export interface ScoringJobData {
  queryId: string;
  candidates: Array<{
    id: string;
    url: string;
    metadata: any;
  }>;
  originalMetadata: any;
}

export interface BatchJobData {
  batchId: string;
  imageRequests: Array<{
    id: string;
    filePath?: string;
    imageUrl?: string;
  }>;
}

// Initialize queue connection
let queueConnection: any = null;
let useRealRedis = false;

async function initQueues() {
  try {
    queueConnection = await initializeQueueConnection();
    useRealRedis = redisClientFactory.isUsingRealRedis('queue');
    console.log(`📊 Queue system using ${useRealRedis ? 'Redis' : 'in-process'} backend (via unified factory)`);
  } catch (error) {
    console.error('❌ Failed to initialize queue connection:', error);
    throw error;
  }
}

// Job queue configuration (for real Redis only)
const queueConfig = {
  connection: null as any, // Will be set dynamically
  defaultJobOptions: {
    removeOnComplete: 50,
    removeOnFail: 20,
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
  },
};

// Queue instances (will be created after initialization)
export let imageAnalysisQueue: any;
export let providerSearchQueue: any;
export let metadataQueue: any;
export let scoringQueue: any;
export let batchQueue: any;

// Create job queues after connection is initialized
export async function createQueues() {
  await initQueues();
  
  if (useRealRedis) {
    // Use real BullMQ queues with Redis
    queueConfig.connection = queueConnection;
    imageAnalysisQueue = new Queue('image-analysis', queueConfig);
    providerSearchQueue = new Queue('provider-search', queueConfig);
    metadataQueue = new Queue('metadata-collection', queueConfig);
    scoringQueue = new Queue('scoring-calculation', queueConfig);
    batchQueue = new Queue('batch-processing', queueConfig);
  } else {
    // Use in-process fallback queues
    imageAnalysisQueue = await createQueueOrFallback('image-analysis');
    providerSearchQueue = await createQueueOrFallback('provider-search');
    metadataQueue = await createQueueOrFallback('metadata-collection');
    scoringQueue = await createQueueOrFallback('scoring-calculation');
    batchQueue = await createQueueOrFallback('batch-processing');
  }
  
  
  // Create queue events
  await createQueueEvents();
  
  console.log('✅ All job queues and events created successfully');
}

// Queue events (will be created after initialization)
export let queueEvents: any = {};

// Create queue events after connection is ready
async function createQueueEvents() {
  if (useRealRedis) {
    // Use real BullMQ QueueEvents with Redis
    const { QueueEvents } = await import('bullmq');
    queueEvents = {
      imageAnalysis: new QueueEvents('image-analysis', { connection: queueConnection }),
      providerSearch: new QueueEvents('provider-search', { connection: queueConnection }),
      metadata: new QueueEvents('metadata-collection', { connection: queueConnection }),
      scoring: new QueueEvents('scoring-calculation', { connection: queueConnection }),
      batch: new QueueEvents('batch-processing', { connection: queueConnection }),
    };
  } else {
    // Mock queue events for in-process queues
    queueEvents = {
      imageAnalysis: { on: () => {} },
      providerSearch: { on: () => {} },
      metadata: { on: () => {} },
      scoring: { on: () => {} },
      batch: { on: () => {} },
    };
  }
}

// Enhanced idempotency and deduplication manager
export class IdempotencyManager {
  // Generate cryptographically secure request hash with canonicalization
  static generateRequestHash(request: {
    filePath?: string;
    imageUrl?: string;
    skipCache?: boolean;
    clientIdempotencyKey?: string;
    pHash?: string; // Include content-derived identity when available
  }): string {
    // Canonicalize URL to handle equivalent forms
    let canonicalUrl: string | undefined;
    if (request.imageUrl) {
      try {
        const url = new URL(request.imageUrl);
        // Sort query parameters for consistent ordering
        url.searchParams.sort();
        canonicalUrl = url.toString().toLowerCase();
      } catch {
        canonicalUrl = request.imageUrl.toLowerCase().trim();
      }
    }
    
    // Build canonical input with content-derived identity preferred
    const canonicalInput = {
      // Use pHash for content identity when available, fallback to file paths
      contentId: request.pHash || request.filePath || canonicalUrl,
      url: canonicalUrl,
      skipCache: request.skipCache || false,
      // Sanitize and limit idempotency key
      clientKey: request.clientIdempotencyKey ? request.clientIdempotencyKey.trim().slice(0, 64) : undefined
    };
    
    // Create deterministic JSON with sorted keys
    const canonicalString = JSON.stringify(canonicalInput, Object.keys(canonicalInput).sort());
    
    // Use SHA-256 for cryptographic security - no truncation
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(canonicalString).digest('hex');
  }
  
  // Check for existing completed result (long-term cache)
  static async getExistingResult(requestHash: string): Promise<any | null> {
    try {
      const client = getQueueConnection();
      if (!client || typeof client.get !== 'function') {
        return null;
      }
      
      const cachedResult = await client.get(`result:${requestHash}`);
      if (cachedResult) {
        const result = JSON.parse(cachedResult);
        console.log(`♻️  Returning cached result for request hash: ${requestHash}`);
        return result;
      }
      
      return null;
    } catch (error) {
      console.warn('⚠️ Failed to get existing result:', error);
      return null;
    }
  }
  
  // Cache completed result for long-term deduplication
  static async cacheResult(requestHash: string, result: any, ttlHours: number = 24): Promise<void> {
    try {
      const client = getQueueConnection();
      if (!client || typeof client.setex !== 'function') {
        return;
      }
      
      const ttlSeconds = ttlHours * 60 * 60;
      await client.setex(`result:${requestHash}`, ttlSeconds, JSON.stringify({
        ...result,
        cached: true,
        cachedAt: new Date().toISOString()
      }));
      
      console.log(`💾 Cached result for ${ttlHours}h with hash: ${requestHash}`);
    } catch (error) {
      console.warn('⚠️ Failed to cache result:', error);
    }
  }
  
  // Atomic request collapsing with race-free operation
  static async shouldCollapseRequest(requestHash: string): Promise<{
    shouldCollapse: boolean;
    existingQueryId?: string;
    existingJobId?: string;
  }> {
    const collapseKey = `collapse:${requestHash}`;
    
    try {
      const client = getQueueConnection();
      if (!client || typeof client.get !== 'function') {
        return { shouldCollapse: false };
      }
      
      const existingData = await client.get(collapseKey);
      
      if (existingData) {
        const parsed = JSON.parse(existingData);
        console.log(`🔗 Request collapsed - existing job found for hash: ${requestHash.slice(0, 8)}...`);
        return {
          shouldCollapse: true,
          existingQueryId: parsed.queryId,
          existingJobId: parsed.jobId
        };
      }
      
      return { shouldCollapse: false };
    } catch (error) {
      console.warn('⚠️ Collapse check failed:', error);
      return { shouldCollapse: false };
    }
  }
  
  // Atomic collapse tracking with race-free SET NX operation
  static async setCollapseTracking(
    requestHash: string, 
    queryId: string, 
    jobId: string, 
    ttlSeconds: number = 600 // Extended to 10 minutes
  ): Promise<{ success: boolean; wasSet: boolean }> {
    const collapseKey = `collapse:${requestHash}`;
    
    try {
      const client = getQueueConnection();
      if (!client || typeof client.set !== 'function') {
        return { success: false, wasSet: false };
      }
      
      const collapseData = JSON.stringify({
        queryId,
        jobId,
        startedAt: new Date().toISOString()
      });
      
      // Atomic SET with NX (only if not exists) and EX (expiry) - race-free
      const result = await client.set(collapseKey, collapseData, 'EX', ttlSeconds, 'NX');
      const wasSet = result === 'OK';
      
      if (wasSet) {
        console.log(`🏷️  Set atomic collapse tracking for ${ttlSeconds}s with hash: ${requestHash.slice(0, 8)}...`);
      } else {
        console.log(`🔗 Collapse key already exists for hash: ${requestHash.slice(0, 8)}...`);
      }
      
      return { success: true, wasSet };
    } catch (error) {
      console.warn('⚠️ Failed to set collapse tracking:', error);
      return { success: false, wasSet: false };
    }
  }
  
  // Force update collapse tracking (overwrites existing)
  static async forceUpdateCollapseTracking(
    requestHash: string, 
    queryId: string, 
    jobId: string, 
    ttlSeconds: number = 600
  ): Promise<void> {
    const collapseKey = `collapse:${requestHash}`;
    
    try {
      const client = getQueueConnection();
      if (!client || typeof client.set !== 'function') {
        return;
      }
      
      const collapseData = JSON.stringify({
        queryId,
        jobId,
        startedAt: new Date().toISOString()
      });
      
      // Force SET (overwrites existing) with expiry
      await client.set(collapseKey, collapseData, 'EX', ttlSeconds);
      console.log(`🔄 Force updated collapse tracking for hash: ${requestHash.slice(0, 8)}...`);
    } catch (error) {
      console.warn('⚠️ Failed to force update collapse tracking:', error);
    }
  }
  
  // Clear collapse tracking when job completes
  static async clearCollapseTracking(requestHash: string): Promise<void> {
    const collapseKey = `collapse:${requestHash}`;
    
    try {
      const client = getQueueConnection();
      if (!client || typeof client.del !== 'function') {
        return;
      }
      
      await client.del(collapseKey);
      console.log(`🗑️  Cleared collapse tracking for hash: ${requestHash.slice(0, 8)}...`);
    } catch (error) {
      console.warn('⚠️ Failed to clear collapse tracking:', error);
    }
  }
}

// Queue statistics and monitoring
export class QueueManager {
  static async getQueueStats() {
    const stats = await Promise.all([
      this.getQueueStatsForQueue(imageAnalysisQueue, 'image-analysis'),
      this.getQueueStatsForQueue(providerSearchQueue, 'provider-search'),
      this.getQueueStatsForQueue(metadataQueue, 'metadata-collection'),
      this.getQueueStatsForQueue(scoringQueue, 'scoring-calculation'),
      this.getQueueStatsForQueue(batchQueue, 'batch-processing'),
    ]);

    return {
      queues: stats,
      timestamp: new Date().toISOString(),
    };
  }

  private static async getQueueStatsForQueue(queue: Queue, name: string) {
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      queue.getWaiting(),
      queue.getActive(),
      queue.getCompleted(),
      queue.getFailed(),
      queue.getDelayed(),
    ]);

    return {
      name,
      waiting: waiting.length,
      active: active.length,
      completed: completed.length,
      failed: failed.length,
      delayed: delayed.length,
    };
  }

  static async addImageAnalysisJob(data: ImageAnalysisJobData, options?: any) {
    return await imageAnalysisQueue.add(JobType.IMAGE_ANALYSIS, data, {
      priority: 1,
      delay: 0,
      ...options,
    });
  }

  static async addProviderSearchJob(data: ProviderSearchJobData, options?: any) {
    const delay = this.calculateProviderDelay(data.provider, data.retry);
    
    return await providerSearchQueue.add(JobType.VISION_SEARCH, data, {
      priority: this.getProviderPriority(data.provider),
      delay,
      ...options,
    });
  }

  static async addMetadataJob(data: MetadataJobData, options?: any) {
    return await metadataQueue.add(JobType.METADATA_COLLECTION, data, {
      priority: 2,
      ...options,
    });
  }

  static async addScoringJob(data: ScoringJobData, options?: any) {
    return await scoringQueue.add(JobType.SCORING_CALCULATION, data, {
      priority: 3,
      ...options,
    });
  }

  static async addBatchJob(data: BatchJobData, options?: any) {
    return await batchQueue.add(JobType.BATCH_PROCESSING, data, {
      priority: 1,
      ...options,
    });
  }

  private static getProviderPriority(provider: string): number {
    const priorities = {
      vision: 1,    // Highest priority
      bing: 2,      // Medium priority  
      tineye: 3,    // Lowest priority
    };
    return priorities[provider as keyof typeof priorities] || 5;
  }

  private static calculateProviderDelay(provider: string, retry: number = 0): number {
    const baseDelays = {
      vision: 0,      // No delay for Vision API
      bing: 1000,     // 1s delay for Bing
      tineye: 2000,   // 2s delay for TinEye
    };
    
    const baseDelay = baseDelays[provider as keyof typeof baseDelays] || 0;
    const jitter = Math.random() * 800 + 200; // 200-1000ms jitter
    const exponentialBackoff = Math.pow(2, retry) * 1000; // 1s, 2s, 4s...
    
    return baseDelay + jitter + exponentialBackoff;
  }

  // Request collapsing - check if job for same pHash exists
  // Legacy method - use IdempotencyManager for new code
  static async shouldCollapseRequest(pHash: string): Promise<boolean> {
    console.log('⚠️  Using legacy shouldCollapseRequest - consider migrating to IdempotencyManager');
    const result = await IdempotencyManager.shouldCollapseRequest(pHash);
    return result.shouldCollapse;
  }

  // Rate limiting for providers
  static async checkProviderRateLimit(provider: string, keyId: string = 'default'): Promise<boolean> {
    const limits = {
      vision: 100,    // 100 requests per hour
      bing: 50,       // 50 requests per hour
      tineye: 20,     // 20 requests per hour
    };

    const limit = limits[provider as keyof typeof limits] || 10;
    const key = `rate:${provider}:${keyId}`;
    
    // Use factory's queue client for rate limiting
    const queueClientStatus = redisClientFactory.getConnectionStatus('queue');
    if (!queueClientStatus || !queueClientStatus.connected) {
      return true; // Allow requests if Redis not available
    }
    
    try {
      const client = getQueueConnection();
      if (!client || typeof client.incr !== 'function') {
        return true;
      }
      
      const current = await client.incr(key);
      if (current === 1) {
        await client.expire(key, 3600); // 1 hour window
      }
      
      return current <= limit;
    } catch (error) {
      console.warn('⚠️ Rate limit check failed:', error);
      return true;
    }
  }

  // Clean up completed/failed jobs
  static async cleanupQueues() {
    const queues = [imageAnalysisQueue, providerSearchQueue, metadataQueue, scoringQueue, batchQueue];
    
    for (const queue of queues) {
      await queue.clean(24 * 60 * 60 * 1000, 50, 'completed'); // Keep 50 completed jobs for 24h
      await queue.clean(7 * 24 * 60 * 60 * 1000, 20, 'failed'); // Keep 20 failed jobs for 7 days
    }
  }
}

// Setup event handlers after queues are created
export function setupQueueEventHandlers() {
  // Error handling for queues
  const queues = [imageAnalysisQueue, providerSearchQueue, metadataQueue, scoringQueue, batchQueue];
  queues.forEach(queue => {
    if (queue && typeof queue.on === 'function') {
      queue.on('error', (error: Error) => {
        console.error(`Queue ${queue.name} error:`, error);
      });
    }
  });

  // Queue events monitoring
  if (queueEvents && Object.values(queueEvents).length > 0) {
    Object.values(queueEvents).forEach((events, index) => {
      const queueNames = ['image-analysis', 'provider-search', 'metadata-collection', 'scoring-calculation', 'batch-processing'];
      const queueName = queueNames[index];
      
      if (events && typeof events.on === 'function') {
        events.on('completed', ({ jobId, returnvalue }) => {
          console.log(`✅ Job ${jobId} completed in ${queueName}:`, returnvalue);
        });
        
        events.on('failed', ({ jobId, failedReason }) => {
          console.error(`❌ Job ${jobId} failed in ${queueName}:`, failedReason);
        });
        
        events.on('progress', ({ jobId, data }) => {
          console.log(`🔄 Job ${jobId} progress in ${queueName}:`, data);
        });
      }
    });
  }
  
  console.log('📊 Queue event handlers setup complete');
}

export default {
  imageAnalysisQueue,
  providerSearchQueue,
  metadataQueue,
  scoringQueue,
  batchQueue,
  QueueManager,
};
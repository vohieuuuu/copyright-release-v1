import { Worker, Job } from 'bullmq';
import { ProviderSearchJobData, JobType } from '../queue/jobQueue';
import { ReverseImageSearchService } from '../services/reverseImageSearch';
import { CacheManager, CacheKeys, CacheTTL } from '../config/redis';

const reverseSearchService = new ReverseImageSearchService();

// Worker for reverse image search with different providers
const providerSearchWorker = new Worker(
  'provider-search',
  async (job: Job<ProviderSearchJobData>) => {
    const { queryId, provider, imageBase64, pHash, retry = 0 } = job.data;
    
    try {
      console.log(`🔍 Processing ${provider} search job ${job.id} for query ${queryId}`);
      
      // Update job progress
      await job.updateProgress(10);
      
      // Check L2 cache for provider results
      const cacheKey = CacheKeys.providerResult(provider, pHash);
      const cachedResult = await CacheManager.get(cacheKey);
      
      if (cachedResult) {
        console.log(`📦 Cache hit for ${provider} results: ${pHash}`);
        await job.updateProgress(100);
        return { 
          success: true, 
          cached: true, 
          provider, 
          results: cachedResult,
          queryId 
        };
      }
      
      await job.updateProgress(30);
      
      // Rate limiting check
      const rateLimitKey = `${provider}_${new Date().getHours()}`;
      const canProceed = await checkProviderRateLimit(provider, rateLimitKey);
      
      if (!canProceed) {
        console.log(`⏱️ Rate limit exceeded for ${provider}, delaying job`);
        throw new Error(`Rate limit exceeded for ${provider}`);
      }
      
      await job.updateProgress(50);
      
      let searchResults;
      const startTime = Date.now();
      
      // Execute search based on provider
      switch (provider) {
        case 'vision':
          searchResults = await reverseSearchService.searchWithGoogleVision(imageBase64);
          break;
        case 'bing':
          // Will be implemented in Phase 3
          throw new Error('Bing Visual Search not yet implemented');
        case 'tineye':
          // Will be implemented in Phase 3
          throw new Error('TinEye search not yet implemented');
        default:
          throw new Error(`Unknown provider: ${provider}`);
      }
      
      const latency = Date.now() - startTime;
      
      await job.updateProgress(80);
      
      // Cache the results (L2 cache)
      const ttl = searchResults.length > 0 ? CacheTTL.L2_PROVIDER_LONG : CacheTTL.L2_PROVIDER_SHORT;
      await CacheManager.setWithTTL(cacheKey, searchResults, ttl);
      
      await job.updateProgress(100);
      
      console.log(`✅ ${provider} search completed for query ${queryId} in ${latency}ms`);
      
      return { 
        success: true, 
        cached: false,
        provider, 
        results: searchResults,
        latency,
        queryId,
        resultCount: searchResults.length
      };
      
    } catch (error) {
      console.error(`❌ ${provider} search failed for query ${queryId}:`, error);
      
      // Implement exponential backoff for retries
      if (retry < 2 && !isUnrecoverableError(error)) {
        console.log(`🔄 Retrying ${provider} search (attempt ${retry + 1})`);
        throw error; // BullMQ will handle retry with backoff
      }
      
      // Return partial result instead of complete failure
      return { 
        success: false, 
        cached: false,
        provider, 
        results: [],
        error: error instanceof Error ? error.message : 'Unknown error',
        queryId,
        resultCount: 0
      };
    }
  },
  {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
    },
    concurrency: 3, // Process 3 provider searches concurrently
    limiter: {
      max: 5,
      duration: 1000, // Max 5 jobs per second to respect API limits
    },
  }
);

// Rate limiting helper
async function checkProviderRateLimit(provider: string, keyId: string): Promise<boolean> {
  const limits = {
    vision: 100,    // 100 requests per hour
    bing: 50,       // 50 requests per hour  
    tineye: 20,     // 20 requests per hour
  };

  const limit = limits[provider as keyof typeof limits] || 10;
  const key = `rate:${provider}:${keyId}`;
  
  const current = await CacheManager.incrWithExpire(key, 3600); // 1 hour window
  return current <= limit;
}

// Error classification
function isUnrecoverableError(error: any): boolean {
  if (!error?.message) return false;
  
  const unrecoverableErrors = [
    'API key not configured',
    'Invalid API key', 
    'Access denied',
    'Image too large',
    'Invalid image format',
    'Quota exceeded'
  ];
  
  return unrecoverableErrors.some(msg => 
    error.message.toLowerCase().includes(msg.toLowerCase())
  );
}

// Circuit breaker pattern for provider health
class ProviderCircuitBreaker {
  private static failures: Map<string, { count: number; lastFailure: number }> = new Map();
  private static readonly FAILURE_THRESHOLD = 5;
  private static readonly RESET_TIMEOUT = 60000; // 1 minute
  
  static isOpen(provider: string): boolean {
    const failure = this.failures.get(provider);
    if (!failure) return false;
    
    if (failure.count >= this.FAILURE_THRESHOLD) {
      const timeSinceLastFailure = Date.now() - failure.lastFailure;
      if (timeSinceLastFailure > this.RESET_TIMEOUT) {
        this.failures.delete(provider);
        return false;
      }
      return true;
    }
    
    return false;
  }
  
  static recordFailure(provider: string): void {
    const current = this.failures.get(provider) || { count: 0, lastFailure: 0 };
    current.count++;
    current.lastFailure = Date.now();
    this.failures.set(provider, current);
  }
  
  static recordSuccess(provider: string): void {
    this.failures.delete(provider);
  }
}

// Worker event handlers
providerSearchWorker.on('completed', (job, result) => {
  if (result.success) {
    ProviderCircuitBreaker.recordSuccess(result.provider);
    console.log(`✅ ${result.provider} search job ${job.id} completed: ${result.resultCount} results`);
  } else {
    ProviderCircuitBreaker.recordFailure(result.provider);
    console.log(`⚠️ ${result.provider} search job ${job.id} failed: ${result.error}`);
  }
});

providerSearchWorker.on('failed', (job, err) => {
  if (job?.data?.provider) {
    ProviderCircuitBreaker.recordFailure(job.data.provider);
  }
  console.error(`❌ Provider search job ${job?.id} failed:`, err);
});

providerSearchWorker.on('error', (err) => {
  console.error('❌ Provider search worker error:', err);
});

providerSearchWorker.on('ready', () => {
  console.log('🟢 Provider search worker ready');
});

export { providerSearchWorker };
export default providerSearchWorker;
import Redis from 'ioredis';
import MockRedis from './mockRedis';
import { 
  redisClientFactory, 
  createMainRedisClient, 
  createSubscriberRedisClient, 
  createPublisherRedisClient 
} from './redisClientFactory';

// Use unified Redis client factory for all Redis connections
let redisClients: {
  redis?: Redis | MockRedis;
  redisSubscriber?: Redis | MockRedis;
  redisPublisher?: Redis | MockRedis;
} = {};

// Initialize clients using the unified factory
async function initializeRedisClients() {
  try {
    console.log('🔄 Initializing unified Redis clients...');
    
    // Create clients through the factory (with proper error handling)
    redisClients.redis = await createMainRedisClient();
    redisClients.redisSubscriber = await createSubscriberRedisClient();
    redisClients.redisPublisher = await createPublisherRedisClient();
    
    console.log('✅ All Redis clients initialized through factory');
  } catch (error) {
    console.error('❌ Failed to initialize Redis clients:', error);
    throw error;
  }
}

// Initialize clients asynchronously
initializeRedisClients().catch(console.error);

// Export getters that will work after initialization
export const redis = new Proxy({} as Redis | MockRedis, {
  get(target, prop) {
    if (redisClients.redis) {
      return (redisClients.redis as any)[prop];
    }
    throw new Error('Redis client not initialized yet');
  }
});

export const redisSubscriber = new Proxy({} as Redis | MockRedis, {
  get(target, prop) {
    if (redisClients.redisSubscriber) {
      return (redisClients.redisSubscriber as any)[prop];
    }
    throw new Error('Redis subscriber not initialized yet');
  }
});

export const redisPublisher = new Proxy({} as Redis | MockRedis, {
  get(target, prop) {
    if (redisClients.redisPublisher) {
      return (redisClients.redisPublisher as any)[prop];
    }
    throw new Error('Redis publisher not initialized yet');
  }
});

// Export factory access for health checks
export { redisClientFactory };

// Cache key patterns
export const CacheKeys = {
  // L1 Cache - Process level (1-5 minutes)
  imageMetadata: (pHash: string, size: number) => `img:meta:${pHash}:${size}`,
  
  // L2 Cache - Provider results (7-30 days)
  providerResult: (provider: string, pHash: string) => `result:${provider}:${pHash}`,
  
  // Request collapsing (30 seconds)
  requestCollapse: (pHash: string) => `collapse:${pHash}`,
  
  // Rate limiting
  rateLimitProvider: (provider: string, key: string) => `rate:${provider}:${key}`,
  
  // Job tracking
  jobStatus: (jobId: string) => `job:${jobId}`,
  jobResult: (jobId: string) => `job:result:${jobId}`,
};

// Cache TTL values (in seconds)
export const CacheTTL = {
  L1_PROCESS: 300,        // 5 minutes
  L2_PROVIDER_SHORT: 604800,   // 7 days
  L2_PROVIDER_LONG: 2592000,   // 30 days
  REQUEST_COLLAPSE: 30,        // 30 seconds
  RATE_LIMIT: 3600,           // 1 hour
  JOB_STATUS: 86400,          // 24 hours
  JOB_RESULT: 604800,         // 7 days
};

// Helper functions for cache operations
export class CacheManager {
  static async setWithTTL(key: string, value: any, ttl: number): Promise<void> {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    await redis.setex(key, ttl, serialized);
  }

  static async get<T>(key: string): Promise<T | null> {
    const value = await redis.get(key);
    if (!value) return null;
    
    try {
      return JSON.parse(value) as T;
    } catch {
      return value as T;
    }
  }

  static async mget<T>(keys: string[]): Promise<(T | null)[]> {
    if (keys.length === 0) return [];
    
    const values = await redis.mget(...keys);
    return values.map(value => {
      if (!value) return null;
      try {
        return JSON.parse(value) as T;
      } catch {
        return value as T;
      }
    });
  }

  static async del(key: string): Promise<void> {
    await redis.del(key);
  }

  static async exists(key: string): Promise<boolean> {
    const result = await redis.exists(key);
    return result === 1;
  }

  static async incrWithExpire(key: string, ttl: number): Promise<number> {
    const result = await redis.incr(key);
    await redis.expire(key, ttl);
    return result;
  }
}

export default redis;
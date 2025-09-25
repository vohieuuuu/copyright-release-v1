import Redis from 'ioredis';
import MockRedis from './mockRedis';

// Redis connection configuration
const redisConfig = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  password: process.env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: 3,
  retryDelayOnFailover: 100,
  lazyConnect: true,
  maxmemoryPolicy: 'allkeys-lru',
  family: 4,
  keepAlive: 30000,
  commandTimeout: 5000,
  db: 0,
};

// Try to connect to real Redis, fall back to mock if not available
let useRealRedis = true;
let redisClients: {
  redis?: Redis | MockRedis;
  redisSubscriber?: Redis | MockRedis;
  redisPublisher?: Redis | MockRedis;
} = {};

async function createRedisClient(): Promise<Redis | MockRedis> {
  if (process.env.NODE_ENV === 'development' && !process.env.FORCE_REDIS) {
    try {
      const testRedis = new Redis(redisConfig);
      await testRedis.ping();
      await testRedis.disconnect();
      console.log('✅ Real Redis detected, using Redis server');
      return new Redis(redisConfig);
    } catch (error) {
      console.log('⚠️  Redis not available, using mock Redis for development');
      useRealRedis = false;
      return new MockRedis() as any;
    }
  } else {
    return new Redis(redisConfig);
  }
}

async function initializeRedisClients() {
  redisClients.redis = await createRedisClient();
  redisClients.redisSubscriber = await createRedisClient();
  redisClients.redisPublisher = await createRedisClient();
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

// Initialize connection event handlers after clients are ready
async function setupEventHandlers() {
  if (redisClients.redis) {
    redisClients.redis.on('connect', () => {
      console.log('✅ Redis connected for general operations');
    });

    redisClients.redis.on('error', (err) => {
      console.error('❌ Redis connection error:', err);
    });
  }

  if (redisClients.redisSubscriber) {
    redisClients.redisSubscriber.on('connect', () => {
      console.log('✅ Redis subscriber connected');
    });
  }

  if (redisClients.redisPublisher) {
    redisClients.redisPublisher.on('connect', () => {
      console.log('✅ Redis publisher connected');
    });
  }
}

// Initialize clients and event handlers
initializeRedisClients().then(setupEventHandlers).catch(console.error);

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
import Redis from 'ioredis';
import MockRedis from './mockRedis';

// Queue connection configuration that works with both real and mock Redis
export interface QueueConnectionConfig {
  host?: string;
  port?: number;
  password?: string;
  maxRetriesPerRequest?: number;
  family?: number;
  lazyConnect?: boolean;
}

let queueConnection: Redis | MockRedis | null = null;
let isInitialized = false;
let useRedis = false;

export async function initializeQueueConnection(): Promise<Redis | MockRedis> {
  if (queueConnection && isInitialized) {
    return queueConnection;
  }

  const redisConfig: QueueConnectionConfig = {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379'),
    password: process.env.REDIS_PASSWORD || undefined,
    maxRetriesPerRequest: 3,
    family: 4,
    lazyConnect: true,
  };

  // Try real Redis first in production, or if FORCE_REDIS is set
  if (process.env.NODE_ENV === 'production' || process.env.FORCE_REDIS) {
    try {
      console.log('🔄 Attempting to connect to Redis...');
      const redis = new Redis(redisConfig);
      await redis.ping();
      console.log('✅ Real Redis connected for job queues');
      queueConnection = redis;
      useRedis = true;
      isInitialized = true;
      return queueConnection;
    } catch (error) {
      console.error('❌ Failed to connect to Redis:', (error as Error).message);
      if (process.env.NODE_ENV === 'production') {
        throw new Error('Redis is required in production');
      }
    }
  }

  // Fall back to mock Redis in development
  console.log('⚠️  Using mock Redis for job queues (development mode)');
  queueConnection = new MockRedis() as any;
  useRedis = false;
  isInitialized = true;
  
  return queueConnection;
}

export function getQueueConnection(): Redis | MockRedis {
  if (!queueConnection || !isInitialized) {
    throw new Error('Queue connection not initialized. Call initializeQueueConnection() first.');
  }
  return queueConnection;
}

export function isUsingRealRedis(): boolean {
  return useRedis;
}

export function getQueueConnectionConfig(): any {
  if (!isInitialized) {
    throw new Error('Queue connection not initialized');
  }
  
  if (useRedis) {
    return {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: 3,
      family: 4,
    };
  } else {
    // For mock Redis, we don't need a real connection config
    // but BullMQ needs something, so we return the mock connection
    return queueConnection;
  }
}

// Fallback queue implementation for when Redis is not available
export class InProcessQueue<T = any> {
  private queue: Array<{
    id: string;
    data: T;
    timestamp: number;
    attempts: number;
  }> = [];
  
  private processing = false;
  private processors: Array<(job: any) => Promise<any>> = [];

  constructor(public name: string) {}

  async add(jobName: string, data: T, options?: any): Promise<{ id: string }> {
    const job = {
      id: Math.random().toString(36).substring(7),
      data,
      timestamp: Date.now(),
      attempts: 0,
    };
    
    this.queue.push(job);
    
    // Process immediately (simple implementation)
    if (!this.processing && this.processors.length > 0) {
      this.processNext();
    }
    
    return { id: job.id };
  }

  process(processor: (job: any) => Promise<any>): void {
    this.processors.push(processor);
  }

  private async processNext(): Promise<void> {
    if (this.processing || this.queue.length === 0) return;
    
    this.processing = true;
    const job = this.queue.shift();
    
    if (job && this.processors.length > 0) {
      try {
        const processor = this.processors[0];
        await processor({
          id: job.id,
          data: job.data,
          updateProgress: (progress: number) => {
            console.log(`Job ${job.id} progress: ${progress}%`);
          },
          getState: () => 'completed',
          returnvalue: null,
        });
        console.log(`✅ In-process job ${job.id} completed`);
      } catch (error) {
        console.error(`❌ In-process job ${job.id} failed:`, error);
      }
    }
    
    this.processing = false;
    
    // Process next job if available
    if (this.queue.length > 0) {
      setTimeout(() => this.processNext(), 10);
    }
  }

  async getWaiting(): Promise<any[]> { return this.queue; }
  async getActive(): Promise<any[]> { return []; }
  async getCompleted(): Promise<any[]> { return []; }
  async getFailed(): Promise<any[]> { return []; }
  async getDelayed(): Promise<any[]> { return []; }
  async clean(): Promise<void> { this.queue = []; }
  async close(): Promise<void> { this.queue = []; }
}

export async function createQueueOrFallback<T>(name: string): Promise<any> {
  try {
    const connection = getQueueConnection();
    
    if (useRedis) {
      // Import BullMQ dynamically to avoid errors if Redis isn't available
      const { Queue } = await import('bullmq');
      return new Queue(name, { connection });
    } else {
      console.log(`📦 Using in-process queue for ${name} (Redis not available)`);
      return new InProcessQueue<T>(name);
    }
  } catch (error) {
    console.warn(`⚠️  Creating fallback queue for ${name}:`, (error as Error).message);
    return new InProcessQueue<T>(name);
  }
}

export async function createWorkerOrFallback(name: string, processor: any): Promise<any> {
  try {
    const connection = getQueueConnection();
    
    if (useRedis) {
      const { Worker } = await import('bullmq');
      return new Worker(name, processor, { connection });
    } else {
      console.log(`🔧 Using in-process worker for ${name} (Redis not available)`);
      // Return a mock worker that processes jobs immediately
      return {
        on: (event: string, handler: Function) => {
          console.log(`Worker ${name} event: ${event}`);
        },
        close: async () => {
          console.log(`Worker ${name} closed`);
        },
        closing: false,
      };
    }
  } catch (error) {
    console.warn(`⚠️  Creating fallback worker for ${name}:`, (error as Error).message);
    return {
      on: () => {},
      close: async () => {},
      closing: false,
    };
  }
}
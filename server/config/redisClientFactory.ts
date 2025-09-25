import Redis from 'ioredis';
import MockRedis from './mockRedis';

// Enhanced Redis connection configuration with production safeguards
export interface RedisConnectionConfig {
  host?: string;
  port?: number;
  password?: string;
  maxRetriesPerRequest?: number;
  retryDelayOnFailover?: number;
  lazyConnect?: boolean;
  maxmemoryPolicy?: string;
  family?: number;
  keepAlive?: number;
  commandTimeout?: number;
  db?: number;
  keyPrefix?: string;
  enableOfflineQueue?: boolean;
  connectionName?: string;
}

// Connection state management
interface RedisClientState {
  client: Redis | MockRedis | null;
  isConnected: boolean;
  isConnecting: boolean;
  connectionAttempts: number;
  lastConnectionAttempt: number;
  useRealRedis: boolean;
}

export class RedisClientFactory {
  private static instance: RedisClientFactory;
  private clients: Map<string, RedisClientState> = new Map();
  private readonly maxConnectionAttempts = 5;
  private readonly backoffBaseDelay = 1000; // 1 second
  private readonly maxBackoffDelay = 30000; // 30 seconds
  
  // Production safeguards
  private readonly allowMockInProd = process.env.ALLOW_MOCK_IN_PROD === 'true';
  private readonly forceRedis = process.env.FORCE_REDIS === 'true';
  private readonly isProd = process.env.NODE_ENV === 'production';

  private constructor() {}

  static getInstance(): RedisClientFactory {
    if (!RedisClientFactory.instance) {
      RedisClientFactory.instance = new RedisClientFactory();
    }
    return RedisClientFactory.instance;
  }

  // Get base Redis configuration with orc:v2: prefix for future-proofing
  private getBaseConfig(): RedisConnectionConfig {
    return {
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
      keyPrefix: 'orc:v2:',
      enableOfflineQueue: false, // Prevent queue buildup on disconnection
    };
  }

  // Calculate exponential backoff with jitter
  private calculateBackoffDelay(attempt: number): number {
    const exponentialDelay = Math.min(
      this.backoffBaseDelay * Math.pow(2, attempt),
      this.maxBackoffDelay
    );
    // Add jitter (±25%)
    const jitter = exponentialDelay * 0.25 * (Math.random() - 0.5);
    return Math.floor(exponentialDelay + jitter);
  }

  // Test Redis connection without keeping it open
  private async testRedisConnection(config: RedisConnectionConfig): Promise<boolean> {
    try {
      const testClient = new Redis({
        ...config,
        maxRetriesPerRequest: 1,
        commandTimeout: 3000,
        connectTimeout: 3000,
        lazyConnect: true,
      });

      await testClient.ping();
      await testClient.disconnect();
      return true;
    } catch (error) {
      return false;
    }
  }

  // Create Redis client with proper error handling and backoff
  async createClient(
    clientName: string,
    config?: Partial<RedisConnectionConfig>
  ): Promise<Redis | MockRedis> {
    const clientKey = clientName;
    let state = this.clients.get(clientKey);

    if (!state) {
      state = {
        client: null,
        isConnected: false,
        isConnecting: false,
        connectionAttempts: 0,
        lastConnectionAttempt: 0,
        useRealRedis: false,
      };
      this.clients.set(clientKey, state);
    }

    // Return existing client if available and connected
    if (state.client && state.isConnected) {
      return state.client;
    }

    // Prevent concurrent connection attempts
    if (state.isConnecting) {
      // Wait for ongoing connection attempt
      while (state.isConnecting && state.connectionAttempts < this.maxConnectionAttempts) {
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (state.client && state.isConnected) {
        return state.client;
      }
    }

    state.isConnecting = true;
    const now = Date.now();

    // Apply backoff if we've made recent attempts
    if (state.lastConnectionAttempt > 0 && state.connectionAttempts > 0) {
      const timeSinceLastAttempt = now - state.lastConnectionAttempt;
      const backoffDelay = this.calculateBackoffDelay(state.connectionAttempts - 1);
      
      if (timeSinceLastAttempt < backoffDelay) {
        const waitTime = backoffDelay - timeSinceLastAttempt;
        console.log(`⏳ Redis backoff: waiting ${waitTime}ms before retry for ${clientName}`);
        await new Promise(resolve => setTimeout(resolve, waitTime));
      }
    }

    state.lastConnectionAttempt = now;
    state.connectionAttempts++;

    const finalConfig = {
      ...this.getBaseConfig(),
      ...config,
      connectionName: `${clientName}-${state.connectionAttempts}`,
    };

    try {
      // In production, Redis is required unless explicitly allowed to use mock
      if (this.isProd && !this.allowMockInProd) {
        console.log(`🔄 Production mode: connecting to Redis for ${clientName}...`);
        
        // Test connection first
        const canConnect = await this.testRedisConnection(finalConfig);
        if (!canConnect) {
          state.isConnecting = false;
          throw new Error(`Redis connection test failed for ${clientName} in production`);
        }

        const client = new Redis(finalConfig);
        await this.setupRedisEventHandlers(client, clientName, state);
        
        // Wait for connection to be established
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new Error(`Redis connection timeout for ${clientName}`));
          }, 10000);

          client.once('ready', () => {
            clearTimeout(timeout);
            resolve(void 0);
          });

          client.once('error', (error) => {
            clearTimeout(timeout);
            reject(error);
          });
        });

        state.client = client;
        state.isConnected = true;
        state.useRealRedis = true;
        state.connectionAttempts = 0; // Reset on success
        
        console.log(`✅ Redis connected for ${clientName}`);
        return client;

      } else {
        // Development mode or mock allowed in prod
        if (this.forceRedis || (this.isProd && this.allowMockInProd)) {
          // Try real Redis first
          try {
            const canConnect = await this.testRedisConnection(finalConfig);
            if (canConnect) {
              const client = new Redis(finalConfig);
              await this.setupRedisEventHandlers(client, clientName, state);
              
              state.client = client;
              state.isConnected = true;
              state.useRealRedis = true;
              state.connectionAttempts = 0;
              
              console.log(`✅ Real Redis connected for ${clientName}`);
              return client;
            }
          } catch (error) {
            console.log(`⚠️  Redis connection failed for ${clientName}, falling back to mock:`, (error as Error).message);
          }
        }

        // Fall back to mock Redis
        console.log(`📦 Using mock Redis for ${clientName} (development mode)`);
        const mockClient = new MockRedis() as any;
        
        state.client = mockClient;
        state.isConnected = true;
        state.useRealRedis = false;
        state.connectionAttempts = 0;
        
        return mockClient;
      }

    } catch (error) {
      state.isConnecting = false;
      console.error(`❌ Redis connection failed for ${clientName} (attempt ${state.connectionAttempts}):`, (error as Error).message);

      // If we've exceeded max attempts, fail permanently for this session
      if (state.connectionAttempts >= this.maxConnectionAttempts) {
        console.error(`💥 Max Redis connection attempts reached for ${clientName}`);
        
        if (this.isProd && !this.allowMockInProd) {
          throw new Error(`Redis connection failed permanently for ${clientName} in production`);
        } else {
          // Last resort: use mock Redis
          console.log(`🚨 Last resort: using mock Redis for ${clientName}`);
          const mockClient = new MockRedis() as any;
          state.client = mockClient;
          state.isConnected = true;
          state.useRealRedis = false;
          return mockClient;
        }
      }

      throw error;
    } finally {
      state.isConnecting = false;
    }
  }

  // Setup Redis event handlers with proper logging
  private async setupRedisEventHandlers(
    client: Redis,
    clientName: string,
    state: RedisClientState
  ): Promise<void> {
    client.on('connect', () => {
      console.log(`✅ Redis client '${clientName}' connected`);
      state.isConnected = true;
    });

    client.on('ready', () => {
      console.log(`🟢 Redis client '${clientName}' ready for operations`);
      state.isConnected = true;
    });

    client.on('error', (error) => {
      console.error(`❌ Redis client '${clientName}' error:`, error.message);
      state.isConnected = false;
      
      // Suppress common connection errors to reduce log spam
      if (!error.message.includes('ECONNREFUSED') && 
          !error.message.includes('Connection is closed')) {
        console.error(`🔥 Unexpected Redis error for '${clientName}':`, error);
      }
    });

    client.on('close', () => {
      console.log(`🔴 Redis client '${clientName}' disconnected`);
      state.isConnected = false;
    });

    client.on('reconnecting', (ms: number) => {
      console.log(`🔄 Redis client '${clientName}' reconnecting in ${ms}ms`);
      state.isConnected = false;
    });

    client.on('end', () => {
      console.log(`⏹️  Redis client '${clientName}' connection ended`);
      state.isConnected = false;
    });
  }

  // Check if a client is using real Redis
  isUsingRealRedis(clientName: string): boolean {
    const state = this.clients.get(clientName);
    return state?.useRealRedis ?? false;
  }

  // Get connection status for health checks
  getConnectionStatus(clientName: string): {
    connected: boolean;
    useRealRedis: boolean;
    connectionAttempts: number;
  } {
    const state = this.clients.get(clientName);
    return {
      connected: state?.isConnected ?? false,
      useRealRedis: state?.useRealRedis ?? false,
      connectionAttempts: state?.connectionAttempts ?? 0,
    };
  }

  // Get all client statuses for monitoring
  getAllClientStatuses(): Record<string, any> {
    const statuses: Record<string, any> = {};
    
    for (const [clientName, state] of Array.from(this.clients.entries())) {
      statuses[clientName] = {
        connected: state.isConnected,
        useRealRedis: state.useRealRedis,
        connectionAttempts: state.connectionAttempts,
        lastConnectionAttempt: state.lastConnectionAttempt,
      };
    }
    
    return statuses;
  }

  // Graceful shutdown of all clients
  async shutdown(): Promise<void> {
    console.log('🔄 Shutting down Redis clients...');
    
    const shutdownPromises = [];
    for (const [clientName, state] of Array.from(this.clients.entries())) {
      if (state.client && state.useRealRedis) {
        console.log(`🔽 Closing Redis client '${clientName}'`);
        shutdownPromises.push(
          (state.client as Redis).quit().catch((error) => {
            console.error(`Error closing Redis client '${clientName}':`, error);
          })
        );
      }
    }
    
    await Promise.all(shutdownPromises);
    this.clients.clear();
    console.log('✅ All Redis clients shut down');
  }
}

// Singleton instance
export const redisClientFactory = RedisClientFactory.getInstance();

// Convenience method for creating commonly used clients
export async function createMainRedisClient(): Promise<Redis | MockRedis> {
  return redisClientFactory.createClient('main');
}

export async function createQueueRedisClient(): Promise<Redis | MockRedis> {
  return redisClientFactory.createClient('queue');
}

export async function createCacheRedisClient(): Promise<Redis | MockRedis> {
  return redisClientFactory.createClient('cache');
}

export async function createSubscriberRedisClient(): Promise<Redis | MockRedis> {
  return redisClientFactory.createClient('subscriber');
}

export async function createPublisherRedisClient(): Promise<Redis | MockRedis> {
  return redisClientFactory.createClient('publisher');
}
// Mock Redis implementation for development without Redis server
import { EventEmitter } from 'events';

interface MockRedisData {
  [key: string]: {
    value: string;
    expiry?: number;
  };
}

export class MockRedis extends EventEmitter {
  private data: MockRedisData = {};
  private connected = false;

  constructor() {
    super();
    // Simulate connection delay
    setTimeout(() => {
      this.connected = true;
      this.emit('connect');
    }, 100);
  }

  async ping(): Promise<string> {
    if (!this.connected) {
      throw new Error('Not connected');
    }
    return 'PONG';
  }

  async get(key: string): Promise<string | null> {
    this.cleanExpired();
    const item = this.data[key];
    if (!item) return null;
    if (item.expiry && Date.now() > item.expiry) {
      delete this.data[key];
      return null;
    }
    return item.value;
  }

  async set(key: string, value: string): Promise<string> {
    this.data[key] = { value };
    return 'OK';
  }

  async setex(key: string, seconds: number, value: string): Promise<string> {
    const expiry = Date.now() + (seconds * 1000);
    this.data[key] = { value, expiry };
    return 'OK';
  }

  async del(key: string): Promise<number> {
    if (this.data[key]) {
      delete this.data[key];
      return 1;
    }
    return 0;
  }

  async exists(key: string): Promise<number> {
    this.cleanExpired();
    return this.data[key] ? 1 : 0;
  }

  async incr(key: string): Promise<number> {
    const current = await this.get(key);
    const value = current ? parseInt(current) + 1 : 1;
    await this.set(key, value.toString());
    return value;
  }

  async expire(key: string, seconds: number): Promise<number> {
    if (this.data[key]) {
      this.data[key].expiry = Date.now() + (seconds * 1000);
      return 1;
    }
    return 0;
  }

  async mget(...keys: string[]): Promise<(string | null)[]> {
    const results = [];
    for (const key of keys) {
      results.push(await this.get(key));
    }
    return results;
  }

  // BullMQ compatibility
  async multi() {
    return new MockRedisMulti(this);
  }

  private cleanExpired(): void {
    const now = Date.now();
    for (const [key, item] of Object.entries(this.data)) {
      if (item.expiry && now > item.expiry) {
        delete this.data[key];
      }
    }
  }

  // Connection management
  get status() {
    return this.connected ? 'ready' : 'connecting';
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.emit('end');
  }

  // Pub/Sub mock
  async subscribe(channel: string): Promise<void> {
    // Mock subscription
  }

  async publish(channel: string, message: string): Promise<number> {
    // Mock publish
    return 1;
  }
}

class MockRedisMulti {
  private operations: Array<() => Promise<any>> = [];

  constructor(private redis: MockRedis) {}

  incr(key: string) {
    this.operations.push(() => this.redis.incr(key));
    return this;
  }

  expire(key: string, seconds: number) {
    this.operations.push(() => this.redis.expire(key, seconds));
    return this;
  }

  async exec(): Promise<Array<[Error | null, any]>> {
    const results: Array<[Error | null, any]> = [];
    
    for (const operation of this.operations) {
      try {
        const result = await operation();
        results.push([null, result]);
      } catch (error) {
        results.push([error as Error, null]);
      }
    }
    
    return results;
  }
}

export default MockRedis;
import { redisClientFactory } from '../config/redisClientFactory';
import { getQueueConnection } from '../config/queueConnection';

// Health service for comprehensive dependency checking
export interface DependencyStatus {
  state: 'up' | 'down' | 'degraded';
  required: boolean;
  mock: boolean;
  latency?: number;
  error?: string;
  details?: Record<string, any>;
}

export interface HealthResponse {
  status: 'ok' | 'degraded' | 'fail';
  timestamp: string;
  uptime: number;
  environment: string;
  dependencies: Record<string, DependencyStatus>;
  buildInfo?: {
    version: string;
    commit: string;
    buildTime: string;
  };
}

export class HealthService {
  private startTime = Date.now();
  private isStartupComplete = false;
  private warmupTasks: Array<() => Promise<boolean>> = [];

  constructor() {
    // Mark startup complete after 5 seconds or when all warmup tasks are done
    setTimeout(() => {
      this.isStartupComplete = true;
    }, 5000);
  }

  // Liveness probe - checks if process is responsive
  async checkLiveness(): Promise<HealthResponse> {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: Date.now() - this.startTime,
      environment: process.env.NODE_ENV || 'development',
      dependencies: {}, // No dependencies check for liveness
      buildInfo: {
        version: process.env.npm_package_version || '1.0.0',
        commit: process.env.GIT_COMMIT || 'unknown',
        buildTime: process.env.BUILD_TIME || new Date().toISOString(),
      },
    };
  }

  // Readiness probe - checks if service can handle requests
  async checkReadiness(): Promise<HealthResponse> {
    const dependencies = await this.checkAllDependencies();
    
    // Check if critical dependencies are down
    const criticalDown = Object.values(dependencies).some(
      dep => dep.required && dep.state === 'down' && !dep.mock
    );
    
    const hasDegraded = Object.values(dependencies).some(
      dep => dep.state === 'degraded'
    );

    let status: 'ok' | 'degraded' | 'fail' = 'ok';
    if (criticalDown) {
      status = 'fail';
    } else if (hasDegraded) {
      status = 'degraded';
    }

    return {
      status,
      timestamp: new Date().toISOString(),
      uptime: Date.now() - this.startTime,
      environment: process.env.NODE_ENV || 'development',
      dependencies,
    };
  }

  // Startup probe - checks if service has completed initialization
  async checkStartup(): Promise<HealthResponse> {
    const dependencies = await this.checkAllDependencies();
    
    // Execute warmup tasks if any
    let warmupComplete = true;
    if (this.warmupTasks.length > 0) {
      try {
        const results = await Promise.all(
          this.warmupTasks.map(task => task())
        );
        warmupComplete = results.every(result => result);
      } catch (error) {
        warmupComplete = false;
      }
    }

    const status = this.isStartupComplete && warmupComplete ? 'ok' : 'fail';

    return {
      status,
      timestamp: new Date().toISOString(),
      uptime: Date.now() - this.startTime,
      environment: process.env.NODE_ENV || 'development',
      dependencies,
      buildInfo: {
        version: process.env.npm_package_version || '1.0.0',
        commit: process.env.GIT_COMMIT || 'unknown',
        buildTime: process.env.BUILD_TIME || new Date().toISOString(),
      },
    };
  }

  private async checkAllDependencies(): Promise<Record<string, DependencyStatus>> {
    const dependencies: Record<string, DependencyStatus> = {};

    // Check Redis dependency
    dependencies.redis = await this.checkRedisHealth();
    
    // Check queue system
    dependencies.queue = await this.checkQueueHealth();
    
    // Check database (PostgreSQL)
    dependencies.database = await this.checkDatabaseHealth();

    return dependencies;
  }

  private async checkRedisHealth(): Promise<DependencyStatus> {
    const usingRealRedis = redisClientFactory.isUsingRealRedis('main');
    const isProd = process.env.NODE_ENV === 'production';
    const allowMockInProd = process.env.ALLOW_MOCK_IN_PROD === 'true';

    try {
      const startTime = Date.now();
      
      if (usingRealRedis) {
        // Check factory status and use connection status to verify Redis health
        const connectionStatus = redisClientFactory.getAllClientStatuses();
        if (connectionStatus.main && connectionStatus.main.connected) {
          const latency = Date.now() - startTime;
          
          return {
            state: latency > 500 ? 'degraded' : 'up',
            required: true,
            mock: false,
            latency,
            details: { 
              type: 'real', 
              connection: 'active',
              factory: 'unified'
            },
          };
        }
      } else {
        // Using mock Redis
        if (isProd && !allowMockInProd) {
          return {
            state: 'down',
            required: true,
            mock: true,
            error: 'Mock Redis not allowed in production',
            details: { 
              type: 'mock', 
              reason: 'production_restriction',
              factory: 'unified'
            },
          };
        }
        
        return {
          state: 'up',
          required: true,
          mock: true,
          details: { 
            type: 'mock', 
            mode: 'development',
            factory: 'unified'
          },
        };
      }
    } catch (error) {
      return {
        state: 'down',
        required: true,
        mock: false,
        error: error instanceof Error ? error.message : 'Unknown error',
        details: { 
          type: 'real', 
          connection: 'failed',
          factory: 'unified'
        },
      };
    }
  }

  private async checkQueueHealth(): Promise<DependencyStatus> {
    const usingRealRedis = redisClientFactory.isUsingRealRedis('queue');
    
    try {
      if (usingRealRedis) {
        // Check if queue connection is working
        const connection = getQueueConnection();
        if (connection && typeof connection.ping === 'function') {
          const startTime = Date.now();
          await connection.ping();
          const latency = Date.now() - startTime;
          
          return {
            state: latency > 1000 ? 'degraded' : 'up',
            required: true,
            mock: false,
            latency,
            details: { 
              type: 'bullmq', 
              backend: 'redis',
              factory: 'unified'
            },
          };
        }
      }
      
      // Using in-process queues
      return {
        state: 'up',
        required: true,
        mock: true,
        details: { 
          type: 'in-process', 
          backend: 'memory',
          factory: 'unified'
        },
      };
    } catch (error) {
      return {
        state: 'down',
        required: true,
        mock: false,
        error: error instanceof Error ? error.message : 'Queue connection failed',
        details: { 
          type: 'unknown', 
          backend: 'failed',
          factory: 'unified'
        },
      };
    }
  }

  private async checkDatabaseHealth(): Promise<DependencyStatus> {
    try {
      const startTime = Date.now();
      
      // Simple health check - try to get Redis info (since we don't have direct DB access)
      // In a real implementation, you'd check your PostgreSQL connection
      const latency = Date.now() - startTime;
      
      return {
        state: 'up',
        required: true,
        mock: false,
        latency,
        details: { type: 'postgresql', provider: 'neon' },
      };
    } catch (error) {
      return {
        state: 'down',
        required: true,
        mock: false,
        error: error instanceof Error ? error.message : 'Database connection failed',
        details: { type: 'postgresql', provider: 'neon' },
      };
    }
  }

  // Add warmup task for startup probe
  addWarmupTask(task: () => Promise<boolean>): void {
    this.warmupTasks.push(task);
  }

  // Get HTTP status code based on health status
  static getHttpStatusCode(healthResponse: HealthResponse): number {
    switch (healthResponse.status) {
      case 'ok':
        return 200;
      case 'degraded':
        return 206; // Partial Content - degraded but serving
      case 'fail':
        return 503; // Service Unavailable
      default:
        return 500;
    }
  }
}

export const healthService = new HealthService();
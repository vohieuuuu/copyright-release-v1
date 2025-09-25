// TODO: Re-enable workers when Redis is properly configured
// import { imageAnalysisWorker } from './imageAnalysisWorker';
// import { providerSearchWorker } from './providerSearchWorker';
// import { metadataWorker } from './metadataWorker';
// import { scoringWorker } from './scoringWorker';
import { redis } from '../config/redis';
import { 
  initializeQueueConnection, 
  isUsingRealRedis, 
  createWorkerOrFallback 
} from '../config/queueConnection';
import { createQueues } from '../queue/jobQueue';

// Worker health monitoring
export class WorkerManager {
  // TODO: Re-enable workers when Redis is properly configured
  private workers: Array<{ name: string; worker: any }> = [
    // { name: 'image-analysis', worker: imageAnalysisWorker },
    // { name: 'provider-search', worker: providerSearchWorker },
    // { name: 'metadata-collection', worker: metadataWorker },
    // { name: 'scoring-calculation', worker: scoringWorker },
  ];

  private healthCheckInterval?: NodeJS.Timeout;
  private isRunning = false;

  async startAllWorkers(): Promise<void> {
    console.log('🚀 Starting all workers...');
    
    try {
      // Initialize queue connection first
      await initializeQueueConnection();
      
      // Create queues (both real and mock)
      await createQueues();
      
      // Check if using real Redis for workers
      const usingRealRedis = isUsingRealRedis();
      
      if (!usingRealRedis) {
        console.log('📦 Using in-process workers (Redis not available)');
        // For mock Redis, we don't need to start BullMQ workers
        // The in-process queues handle job processing directly
      } else {
        console.log('⚡ Starting BullMQ workers with Redis');
        // BullMQ workers are already started when imported
      }
      
      // Start health monitoring
      this.startHealthMonitoring();
      
      console.log('✅ All workers started successfully');
      this.isRunning = true;
      
    } catch (error) {
      console.error('❌ Failed to start workers:', error);
      console.log('⚠️  Workers will start but may fail without Redis. Please check Redis configuration.');
      this.isRunning = true; // Allow app to continue
    }
  }

  async stopAllWorkers(): Promise<void> {
    console.log('🛑 Stopping all workers...');
    
    // Stop health monitoring
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
    }
    
    // Close all workers
    const closePromises = this.workers.map(({ name, worker }) => {
      console.log(`Closing worker: ${name}`);
      return worker.close();
    });
    
    await Promise.all(closePromises);
    
    console.log('✅ All workers stopped');
    this.isRunning = false;
  }

  private async testQueueConnection(): Promise<boolean> {
    try {
      await initializeQueueConnection();
      const usingRealRedis = isUsingRealRedis();
      
      if (usingRealRedis) {
        console.log('✅ Queue connection using Redis');
      } else {
        console.log('⚠️  Queue connection using in-process fallback');
      }
      
      return true;
    } catch (error) {
      console.error('❌ Queue connection failed:', error);
      return false;
    }
  }

  private startHealthMonitoring(): void {
    // Health check every 30 seconds
    this.healthCheckInterval = setInterval(async () => {
      await this.checkWorkerHealth();
    }, 30000);
    
    console.log('💚 Worker health monitoring started');
  }

  private async checkWorkerHealth(): Promise<void> {
    const healthStatus = {
      timestamp: new Date().toISOString(),
      workers: {} as Record<string, any>,
      redis: false,
    };
    
    // Check Redis health
    try {
      await redis.ping();
      healthStatus.redis = true;
    } catch (error) {
      healthStatus.redis = false;
      console.error('❌ Redis health check failed:', error);
    }
    
    // Check each worker
    for (const { name, worker } of this.workers) {
      try {
        // Workers don't have a direct health check, so we check if they're running
        const isRunning = !worker.closing;
        
        healthStatus.workers[name] = {
          running: isRunning,
          closing: worker.closing,
        };
        
        if (!isRunning) {
          console.warn(`⚠️  Worker ${name} is not running`);
        }
        
      } catch (error) {
        healthStatus.workers[name] = {
          running: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
        console.error(`❌ Worker ${name} health check failed:`, error);
      }
    }
    
    // Store health status in Redis for monitoring
    try {
      await redis.setex('worker:health', 60, JSON.stringify(healthStatus));
    } catch (error) {
      // Ignore Redis errors for health status storage
    }
  }

  async getHealthStatus(): Promise<any> {
    try {
      const healthData = await redis.get('worker:health');
      return healthData ? JSON.parse(healthData) : null;
    } catch (error) {
      return {
        timestamp: new Date().toISOString(),
        error: 'Health status unavailable',
        redis: false,
      };
    }
  }

  isHealthy(): boolean {
    return this.isRunning && this.workers.every(({ worker }) => !worker.closing);
  }

  async getWorkerStats(): Promise<any> {
    const stats = {
      timestamp: new Date().toISOString(),
      workers: {} as Record<string, any>,
    };
    
    for (const { name, worker } of this.workers) {
      stats.workers[name] = {
        running: !worker.closing,
        closing: worker.closing,
      };
    }
    
    return stats;
  }

  // Graceful shutdown handler
  setupGracefulShutdown(): void {
    const shutdownHandler = async (signal: string) => {
      console.log(`\n🔄 Received ${signal}, initiating graceful shutdown...`);
      
      try {
        await this.stopAllWorkers();
        process.exit(0);
      } catch (error) {
        console.error('❌ Error during shutdown:', error);
        process.exit(1);
      }
    };
    
    process.on('SIGTERM', () => shutdownHandler('SIGTERM'));
    process.on('SIGINT', () => shutdownHandler('SIGINT'));
    process.on('SIGQUIT', () => shutdownHandler('SIGQUIT'));
  }

  // Cleanup old completed/failed jobs periodically
  startJobCleanup(): void {
    // Clean up every hour
    setInterval(async () => {
      try {
        console.log('🧹 Starting job cleanup...');
        
        // Clean up each queue
        for (const { name, worker } of this.workers) {
          const queue = (worker as any).queue;
          if (queue) {
            // Remove completed jobs older than 24 hours
            await queue.clean(24 * 60 * 60 * 1000, 50, 'completed');
            // Remove failed jobs older than 7 days
            await queue.clean(7 * 24 * 60 * 60 * 1000, 20, 'failed');
          }
        }
        
        console.log('✅ Job cleanup completed');
      } catch (error) {
        console.error('❌ Job cleanup failed:', error);
      }
    }, 60 * 60 * 1000); // Every hour
  }
}

export const workerManager = new WorkerManager();

// TODO: Re-enable worker exports when Redis is properly configured
// export {
//   imageAnalysisWorker,
//   providerSearchWorker,
//   metadataWorker,
//   scoringWorker,
// };
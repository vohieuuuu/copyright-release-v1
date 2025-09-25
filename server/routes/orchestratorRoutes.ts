import type { Express } from "express";
import { orchestratorService } from '../orchestrator/orchestratorService';
import { workerManager } from '../workers/workerManager';
import { QueueManager } from '../queue/jobQueue';
import { checkImageSchema, ErrorCode } from "@shared/schema";
import { healthService, HealthService } from '../health/healthService';
import { asyncHandler, sendSuccess, createValidationError, createNotFoundError, AppError } from '../middleware/errorHandler';

export function registerOrchestratorRoutes(app: Express): void {
  
  // New orchestrated image analysis endpoint
  app.post('/api/v2/analyze', asyncHandler(async (req, res) => {
      const validation = checkImageSchema.safeParse(req.body);
      if (!validation.success) {
        throw createValidationError('Vui lòng cung cấp URL hình ảnh hoặc upload file', 
          validation.error.issues.map(issue => ({
            field: issue.path.join('.'),
            constraint: issue.message
          })));
      }

      const { imageUrl } = validation.data;
      
      // Security checks (same as original)
      if (imageUrl) {
        try {
          const parsedUrl = new URL(imageUrl);
          if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
            throw new AppError(ErrorCode.UNSAFE_PROTOCOL);
          }
          
          const hostname = parsedUrl.hostname.toLowerCase();
          if (hostname === 'localhost' || 
              hostname.startsWith('127.') ||
              hostname.startsWith('10.') ||
              hostname.startsWith('192.168.') ||
              hostname.match(/^172\.(1[6-9]|2[0-9]|3[01])\./) ||
              hostname.startsWith('169.254.') ||
              hostname === '::1' ||
              hostname.startsWith('fc00:') ||
              hostname.startsWith('fe80:')) {
            throw new AppError(ErrorCode.PRIVATE_NETWORK_ACCESS);
          }
        } catch (urlError) {
          if (urlError instanceof AppError) throw urlError;
          throw new AppError(ErrorCode.INVALID_URL);
        }
      }

      // Extract idempotency key from headers for deduplication
      const idempotencyKey = req.headers['idempotency-key'] as string || 
                            req.headers['x-request-id'] as string ||
                            req.headers['x-idempotency-key'] as string;

      // Start orchestrated analysis with idempotency support
      const result = await orchestratorService.orchestrateImageAnalysis({
        imageUrl,
        priority: 1,
        idempotencyKey: idempotencyKey ? String(idempotencyKey).slice(0, 64) : undefined, // Consistent with hash input
      });

      // Enhanced API semantics with proper status codes for idempotency
      if (result.cached) {
        // 200 OK for cached results - immediate response
        return res.status(200).json({
          success: true,
          queryId: result.queryId,
          jobId: result.jobId,
          cached: true,
          message: 'Kết quả từ cache. Phân tích đã hoàn thành trước đó.',
          ...result // Include cached result data
        });
      } else if (result.collapsed || result.status === 'processing') {
        // 202 Accepted for collapsed/existing jobs - processing
        return res.status(202).json({
          success: true,
          queryId: result.queryId,
          jobId: result.jobId,
          collapsed: true,
          status: 'processing',
          message: 'Yêu cầu tương tự đang xử lý. Sử dụng /api/v2/status/' + result.jobId + ' để theo dõi.',
        });
      } else {
        // 202 Accepted for new jobs - started processing
        return res.status(202).json({
          success: true,
          queryId: result.queryId,
          jobId: result.jobId,
          status: 'started',
          message: 'Phân tích được bắt đầu. Sử dụng /api/v2/status/' + result.jobId + ' để theo dõi tiến độ.',
        });
      }

  }));

  // Job status endpoint
  app.get('/api/v2/status/:jobId', asyncHandler(async (req, res) => {
    const { jobId } = req.params;
    
    const status = await orchestratorService.getJobStatus(jobId);
    if (!status) {
      throw createNotFoundError('job');
    }

    sendSuccess(res, status);
  }));

  // Upload with orchestrator
  app.post('/api/v2/upload', asyncHandler(async (req, res) => {
    // This will be implemented when we add file upload to orchestrator
    throw new AppError(ErrorCode.UNSUPPORTED_EXPORT_FORMAT, 'Upload v2 chưa được triển khai.');
  }));

  // Kubernetes-style health probes with proper semantics
  
  // Liveness probe - checks if process is responsive
  app.get('/api/v2/live', async (req, res) => {
    try {
      const health = await healthService.checkLiveness();
      const statusCode = HealthService.getHttpStatusCode(health);
      res.status(statusCode).json(health);
    } catch (error) {
      console.error('Liveness check error:', error);
      res.status(500).json({
        status: 'fail',
        timestamp: new Date().toISOString(),
        error: 'Liveness check failed',
      });
    }
  });

  // Readiness probe - checks if service can handle requests
  app.get('/api/v2/ready', async (req, res) => {
    try {
      const health = await healthService.checkReadiness();
      const statusCode = HealthService.getHttpStatusCode(health);
      res.status(statusCode).json(health);
    } catch (error) {
      console.error('Readiness check error:', error);
      res.status(503).json({
        status: 'fail',
        timestamp: new Date().toISOString(),
        error: 'Readiness check failed',
      });
    }
  });

  // Startup probe - checks if service has completed initialization
  app.get('/api/v2/startup', async (req, res) => {
    try {
      const health = await healthService.checkStartup();
      const statusCode = HealthService.getHttpStatusCode(health);
      res.status(statusCode).json(health);
    } catch (error) {
      console.error('Startup check error:', error);
      res.status(503).json({
        status: 'fail',
        timestamp: new Date().toISOString(),
        error: 'Startup check failed',
      });
    }
  });

  // Legacy health endpoint (backwards compatibility)
  app.get('/api/v2/health', async (req, res) => {
    try {
      const health = await healthService.checkReadiness();
      const statusCode = HealthService.getHttpStatusCode(health);
      res.status(statusCode).json(health);
    } catch (error) {
      console.error('Health check error:', error);
      res.status(503).json({
        status: 'fail',
        timestamp: new Date().toISOString(),
        error: 'Health check failed',
      });
    }
  });

  // Queue statistics
  app.get('/api/v2/stats', asyncHandler(async (req, res) => {
    const [systemStats, workerStats] = await Promise.all([
      orchestratorService.getSystemStats(),
      workerManager.getWorkerStats(),
    ]);

    sendSuccess(res, {
      system: systemStats,
      workers: workerStats,
    });
  }));

  // Admin endpoints (basic implementation)
  app.get('/api/v2/admin/queues', asyncHandler(async (req, res) => {
    const queueStats = await QueueManager.getQueueStats();
    sendSuccess(res, queueStats);
  }));

  // Cleanup endpoint
  app.post('/api/v2/admin/cleanup', asyncHandler(async (req, res) => {
    await Promise.all([
      QueueManager.cleanupQueues(),
      orchestratorService.cleanup(),
    ]);

    sendSuccess(res, null, 'Cleanup completed successfully');
  }));

  console.log('✅ Orchestrator routes registered');
}
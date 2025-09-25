import type { Express } from "express";
import { orchestratorService } from '../orchestrator/orchestratorService';
import { workerManager } from '../workers/workerManager';
import { QueueManager } from '../queue/jobQueue';
import { checkImageSchema } from "@shared/schema";

export function registerOrchestratorRoutes(app: Express): void {
  
  // New orchestrated image analysis endpoint
  app.post('/api/v2/analyze', async (req, res) => {
    try {
      const validation = checkImageSchema.safeParse(req.body);
      if (!validation.success) {
        return res.status(400).json({ 
          error: 'Vui lòng cung cấp URL hình ảnh hoặc upload file',
          details: validation.error.issues 
        });
      }

      const { imageUrl } = validation.data;
      
      // Security checks (same as original)
      if (imageUrl) {
        try {
          const parsedUrl = new URL(imageUrl);
          if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
            return res.status(400).json({ error: 'URL không hợp lệ. Chỉ hỗ trợ HTTP và HTTPS.' });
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
            return res.status(400).json({ error: 'Không thể truy cập mạng nội bộ.' });
          }
        } catch (urlError) {
          return res.status(400).json({ error: 'URL không hợp lệ.' });
        }
      }

      // Start orchestrated analysis
      const result = await orchestratorService.orchestrateImageAnalysis({
        imageUrl,
        priority: 1,
      });

      res.json({
        success: true,
        queryId: result.queryId,
        jobId: result.jobId,
        message: 'Phân tích được bắt đầu. Sử dụng /api/v2/status/{jobId} để theo dõi tiến độ.',
      });

    } catch (error) {
      console.error('V2 Analyze error:', error);
      
      if (error instanceof Error) {
        if (error.message.includes('Invalid protocol')) {
          return res.status(400).json({ error: 'URL không hợp lệ. Chỉ hỗ trợ HTTP và HTTPS.' });
        }
        if (error.message.includes('Access to private networks')) {
          return res.status(400).json({ error: 'Không thể truy cập mạng nội bộ.' });
        }
        if (error.message.includes('timeout')) {
          return res.status(408).json({ error: 'Quá thời gian chờ khi phân tích hình ảnh.' });
        }
        if (error.message.includes('Image too large')) {
          return res.status(400).json({ error: 'Hình ảnh quá lớn. Kích thước tối đa là 10MB.' });
        }
      }
      
      res.status(500).json({ error: 'Có lỗi xảy ra khi phân tích hình ảnh.' });
    }
  });

  // Job status endpoint
  app.get('/api/v2/status/:jobId', async (req, res) => {
    try {
      const { jobId } = req.params;
      
      const status = await orchestratorService.getJobStatus(jobId);
      if (!status) {
        return res.status(404).json({ error: 'Không tìm thấy job này.' });
      }

      res.json({
        success: true,
        ...status,
      });

    } catch (error) {
      console.error('Status check error:', error);
      res.status(500).json({ error: 'Có lỗi khi kiểm tra trạng thái.' });
    }
  });

  // Upload with orchestrator
  app.post('/api/v2/upload', async (req, res) => {
    // This will be implemented when we add file upload to orchestrator
    res.status(501).json({ error: 'Upload v2 chưa được triển khai.' });
  });

  // System health and monitoring endpoints
  app.get('/api/v2/health', async (req, res) => {
    try {
      const healthStatus = await workerManager.getHealthStatus();
      const isHealthy = workerManager.isHealthy();
      
      res.status(isHealthy ? 200 : 503).json({
        status: isHealthy ? 'healthy' : 'degraded',
        timestamp: new Date().toISOString(),
        ...healthStatus,
      });

    } catch (error) {
      console.error('Health check error:', error);
      res.status(503).json({
        status: 'error',
        error: 'Health check failed',
        timestamp: new Date().toISOString(),
      });
    }
  });

  // Queue statistics
  app.get('/api/v2/stats', async (req, res) => {
    try {
      const [systemStats, workerStats] = await Promise.all([
        orchestratorService.getSystemStats(),
        workerManager.getWorkerStats(),
      ]);

      res.json({
        success: true,
        timestamp: new Date().toISOString(),
        system: systemStats,
        workers: workerStats,
      });

    } catch (error) {
      console.error('Stats error:', error);
      res.status(500).json({ error: 'Có lỗi khi lấy thống kê hệ thống.' });
    }
  });

  // Admin endpoints (basic implementation)
  app.get('/api/v2/admin/queues', async (req, res) => {
    try {
      const queueStats = await QueueManager.getQueueStats();
      res.json({
        success: true,
        ...queueStats,
      });

    } catch (error) {
      console.error('Queue stats error:', error);
      res.status(500).json({ error: 'Có lỗi khi lấy thống kê queue.' });
    }
  });

  // Cleanup endpoint
  app.post('/api/v2/admin/cleanup', async (req, res) => {
    try {
      await Promise.all([
        QueueManager.cleanupQueues(),
        orchestratorService.cleanup(),
      ]);

      res.json({
        success: true,
        message: 'Cleanup completed successfully',
        timestamp: new Date().toISOString(),
      });

    } catch (error) {
      console.error('Cleanup error:', error);
      res.status(500).json({ error: 'Có lỗi khi thực hiện cleanup.' });
    }
  });

  console.log('✅ Orchestrator routes registered');
}
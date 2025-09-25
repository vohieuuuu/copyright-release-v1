import type { Express } from "express";
import { createServer, type Server } from "http";
import multer from 'multer';
import { storage } from "./storage";
import { checkImageSchema, type CheckImageRequest } from "@shared/schema";
import { ImageAnalysisService } from './services/imageAnalysis';
import { ReverseImageSearchService } from './services/reverseImageSearch';
import { MetadataCollectorService } from './services/metadataCollector';
import { ScoringEngine } from './services/scoringEngine';
import { readFile, unlink } from 'fs/promises';
import path from 'path';
import { registerOrchestratorRoutes } from './routes/orchestratorRoutes';
import { workerManager } from './workers/workerManager';

// Configure multer for file uploads
const upload = multer({
  dest: 'uploads/',
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ hỗ trợ định dạng JPG, PNG và WebP'));
    }
  }
});

export async function registerRoutes(app: Express): Promise<Server> {
  const imageAnalysis = new ImageAnalysisService();
  const reverseSearch = new ReverseImageSearchService();
  const metadataCollector = new MetadataCollectorService();
  const scoringEngine = new ScoringEngine();

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // Upload image endpoint
  app.post('/api/upload', upload.single('image'), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'Vui lòng chọn file hình ảnh' });
      }

      const uploadId = req.file.filename;
      const filePath = req.file.path;

      // Analyze the uploaded image
      const metadata = await imageAnalysis.analyzeImage(filePath);

      res.json({
        uploadId,
        metadata: {
          width: metadata.width,
          height: metadata.height,
          format: metadata.format,
          fileSize: metadata.fileSize,
          pHash: metadata.pHash,
          exifData: metadata.exifData
        }
      });
    } catch (error) {
      console.error('Upload error:', error);
      
      if (error instanceof Error) {
        if (error.message.includes('File too large')) {
          return res.status(400).json({ error: 'File quá lớn. Kích thước tối đa là 10MB.' });
        }
        if (error.message.includes('Chỉ hỗ trợ định dạng')) {
          return res.status(400).json({ error: error.message });
        }
      }
      
      res.status(500).json({ error: 'Lỗi xử lý file. Vui lòng thử lại.' });
    }
  });

  // Main image check endpoint
  app.post('/api/check', async (req, res) => {
    try {
      const validatedData = checkImageSchema.parse(req.body);
      const startTime = Date.now();

      // Create query record
      const query = await storage.createQuery({
        status: 'processing',
        inputType: validatedData.imageUrl ? 'url' : 'upload',
        originalUrl: validatedData.imageUrl || undefined,
        filePath: validatedData.uploadId ? path.join('uploads', validatedData.uploadId) : undefined
      });

      let imageMetadata;
      let imageBuffer: Buffer;

      // Analyze image based on input type
      if (validatedData.imageUrl) {
        const result = await imageAnalysis.analyzeImageFromUrl(validatedData.imageUrl);
        imageMetadata = result.metadata;
        imageBuffer = result.buffer;
      } else if (validatedData.uploadId) {
        const filePath = path.join('uploads', validatedData.uploadId);
        imageMetadata = await imageAnalysis.analyzeImage(filePath);
        imageBuffer = await readFile(filePath);
        
        // Clean up uploaded file after processing
        setTimeout(async () => {
          try {
            await unlink(filePath);
          } catch (error) {
            console.warn('Failed to delete uploaded file:', error);
          }
        }, 60000); // Delete after 1 minute
      } else {
        return res.status(400).json({ error: 'Vui lòng cung cấp URL hình ảnh hoặc upload file' });
      }

      // Update query with image metadata
      await storage.updateQuery(query.id, {
        pHash: imageMetadata.pHash,
        exifData: imageMetadata.exifData,
        imageWidth: imageMetadata.width,
        imageHeight: imageMetadata.height,
        fileSize: imageMetadata.fileSize,
        mimeType: `image/${imageMetadata.format}`
      });

      // Perform reverse image search
      const searchResults = await reverseSearch.searchWithImageBuffer(imageBuffer);

      // Collect metadata for each result
      const candidatesData = await Promise.allSettled(
        searchResults.slice(0, validatedData.maxCandidates).map(async (result) => {
          const metadata = await metadataCollector.collectMetadata(result.url);
          return {
            url: result.url,
            metadata,
            imageSize: result.width && result.height ? { width: result.width, height: result.height } : undefined
          };
        })
      );

      // Filter successful results and score them
      const validCandidates = candidatesData
        .filter((result): result is PromiseFulfilledResult<any> => result.status === 'fulfilled')
        .map(result => result.value);

      const scoredCandidates = scoringEngine.scoreMultipleCandidates(validCandidates, imageMetadata.exifData);

      // Save candidates to database
      const savedCandidates = await Promise.all(
        scoredCandidates.map(async (candidate, index) => {
          const savedCandidate = await storage.createCandidate({
            queryId: query.id,
            url: candidate.url,
            domainType: candidate.domainType,
            imageWidth: candidate.imageWidth,
            imageHeight: candidate.imageHeight,
            dates: candidate.dates,
            evidence: candidate.evidence,
            score: candidate.score,
            rank: index + 1,
            title: candidate.title,
            description: candidate.description
          });

          // Save evidence for each candidate
          if (candidate.evidence.length > 0) {
            await storage.createEvidence({
              candidateId: savedCandidate.id,
              source: 'combined',
              data: {
                evidence: candidate.evidence,
                dates: candidate.dates,
                rationale: candidate.rationale
              }
            });
          }

          return savedCandidate;
        })
      );

      const processingTime = Date.now() - startTime;

      // Update query status and save metrics
      await storage.updateQuery(query.id, {
        status: 'completed',
        processingTimeMs: processingTime
      });

      await storage.createMetrics({
        queryId: query.id,
        providerBreakdown: {
          vision: searchResults.length,
          metadata: validCandidates.length,
          scored: scoredCandidates.length
        },
        totalLatencyMs: processingTime,
        cacheHits: 0
      });

      // Prepare response
      const bestOriginal = scoredCandidates[0] || null;
      
      const response = {
        queryId: query.id,
        query: {
          pHash: imageMetadata.pHash,
          exif: imageMetadata.exifData,
          size: [imageMetadata.width, imageMetadata.height]
        },
        candidates: scoredCandidates.map(candidate => ({
          url: candidate.url,
          domainType: candidate.domainType,
          imageSize: candidate.imageWidth && candidate.imageHeight ? 
            [candidate.imageWidth, candidate.imageHeight] : null,
          dates: candidate.dates,
          evidence: candidate.evidence,
          score: Math.round(candidate.score * 100) / 100,
          title: candidate.title,
          description: candidate.description
        })),
        bestOriginal: bestOriginal ? {
          url: bestOriginal.url,
          firstSeenDateUtc: Object.values(bestOriginal.dates)[0] || null,
          firstSeenDateLocal: Object.values(bestOriginal.dates)[0] ? 
            new Date(Object.values(bestOriginal.dates)[0]).toLocaleString('vi-VN', { 
              timeZone: 'Asia/Ho_Chi_Minh',
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit'
            }) : null,
          confidence: Math.round(bestOriginal.confidence * 100) / 100,
          rationale: bestOriginal.rationale,
          domainType: bestOriginal.domainType,
          evidence: bestOriginal.evidence
        } : null,
        warnings: scoredCandidates.length === 0 ? 
          ['Không tìm thấy kết quả phù hợp. Hãy thử với hình ảnh khác.'] : [],
        processingMs: processingTime
      };

      res.json(response);
    } catch (error) {
      console.error('Check image error:', error);
      
      if (error instanceof Error) {
        if (error.message.includes('quota') || error.message.includes('API key')) {
          return res.status(429).json({ 
            error: 'Đã vượt quota hoặc API key không hợp lệ. Vui lòng thử lại sau.' 
          });
        }
        if (error.message.includes('timeout')) {
          return res.status(408).json({ 
            error: 'Hết thời gian chờ. Vui lòng thử lại với hình ảnh nhỏ hơn.' 
          });
        }
        if (error.message.includes('HTTP 404')) {
          return res.status(400).json({ 
            error: 'Không thể tải hình ảnh từ URL này. Vui lòng kiểm tra lại URL.' 
          });
        }
        if (error.message.includes('Invalid content type')) {
          return res.status(400).json({ 
            error: 'URL không phải là hình ảnh hợp lệ. Vui lòng sử dụng URL hình ảnh trực tiếp.' 
          });
        }
        if (error.message.includes('Failed to analyze image from URL')) {
          return res.status(400).json({ 
            error: 'Không thể phân tích hình ảnh từ URL này. Vui lòng thử URL khác.' 
          });
        }
        if (error.message.includes('Invalid protocol')) {
          return res.status(400).json({ 
            error: 'URL không hợp lệ. Chỉ hỗ trợ HTTP và HTTPS.' 
          });
        }
        if (error.message.includes('Access to private networks')) {
          return res.status(400).json({ 
            error: 'Không thể truy cập mạng nội bộ.' 
          });
        }
        if (error.message.includes('Image too large')) {
          return res.status(400).json({ 
            error: 'Hình ảnh quá lớn. Kích thước tối đa là 10MB.' 
          });
        }
      }
      
      res.status(500).json({ error: 'Lỗi hệ thống. Vui lòng thử lại sau.' });
    }
  });

  // Get query results endpoint
  app.get('/api/query/:id', async (req, res) => {
    try {
      const query = await storage.getQuery(req.params.id);
      if (!query) {
        return res.status(404).json({ error: 'Query not found' });
      }

      const candidates = await storage.getCandidatesByQuery(query.id);
      
      res.json({
        query,
        candidates
      });
    } catch (error) {
      console.error('Get query error:', error);
      res.status(500).json({ error: 'Failed to retrieve query results' });
    }
  });

  // Export results endpoint
  app.get('/api/query/:id/export', async (req, res) => {
    try {
      const format = req.query.format as string || 'json';
      const query = await storage.getQuery(req.params.id);
      
      if (!query) {
        return res.status(404).json({ error: 'Query not found' });
      }

      const candidates = await storage.getCandidatesByQuery(query.id);
      
      const exportData = {
        query,
        candidates,
        exportedAt: new Date().toISOString(),
        timezone: 'Asia/Ho_Chi_Minh'
      };

      switch (format.toLowerCase()) {
        case 'json':
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Content-Disposition', `attachment; filename="image-origin-${query.id}.json"`);
          res.json(exportData);
          break;
        
        case 'csv':
          res.setHeader('Content-Type', 'text/csv');
          res.setHeader('Content-Disposition', `attachment; filename="image-origin-${query.id}.csv"`);
          
          const csvHeader = 'URL,Domain Type,Score,Evidence,Dates\n';
          const csvRows = candidates.map(candidate => {
            const dates = typeof candidate.dates === 'object' && candidate.dates !== null ? 
              Object.entries(candidate.dates).map(([k, v]) => `${k}:${v}`).join(';') : '';
            const evidence = Array.isArray(candidate.evidence) ? candidate.evidence.join(';') : '';
            return `"${candidate.url}","${candidate.domainType}",${candidate.score},"${evidence}","${dates}"`;
          }).join('\n');
          
          res.send(csvHeader + csvRows);
          break;
        
        default:
          return res.status(400).json({ error: 'Unsupported export format. Use json or csv.' });
      }
    } catch (error) {
      console.error('Export error:', error);
      res.status(500).json({ error: 'Failed to export results' });
    }
  });

  // Recent queries endpoint
  app.get('/api/queries/recent', async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 10;
      const queries = await storage.getRecentQueries(limit);
      res.json(queries);
    } catch (error) {
      console.error('Get recent queries error:', error);
      res.status(500).json({ error: 'Failed to retrieve recent queries' });
    }
  });

  // Register orchestrator v2 routes
  registerOrchestratorRoutes(app);
  
  // Initialize orchestrator system
  console.log('✅ Orchestrator routes registered');
  
  // TODO: Enable workers when Redis is properly configured
  // Currently disabled to prevent Redis connection spam
  console.log('⚠️  Workers disabled temporarily - orchestrator running in sync mode');
  console.log('🎼 Orchestrator system started successfully (sync mode)');

  const httpServer = createServer(app);
  return httpServer;
}

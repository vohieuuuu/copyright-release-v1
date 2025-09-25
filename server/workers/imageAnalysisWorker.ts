import { Worker, Job } from 'bullmq';
import { ImageAnalysisJobData, JobType } from '../queue/jobQueue';
import { ImageAnalysisService } from '../services/imageAnalysis';
import { storage } from '../storage';
import { CacheManager, CacheKeys, CacheTTL } from '../config/redis';

const imageAnalysisService = new ImageAnalysisService();

// Worker for image analysis tasks
const imageAnalysisWorker = new Worker(
  'image-analysis',
  async (job: Job<ImageAnalysisJobData>) => {
    const { queryId, filePath, imageUrl, pHash } = job.data;
    
    try {
      console.log(`🔍 Processing image analysis job ${job.id} for query ${queryId}`);
      
      // Update job progress
      await job.updateProgress(10);
      
      let metadata;
      let buffer: Buffer;
      
      // Check L1 cache first if pHash is available
      if (pHash) {
        const cacheKey = CacheKeys.imageMetadata(pHash, 0);
        const cachedMetadata = await CacheManager.get(cacheKey);
        if (cachedMetadata) {
          console.log(`📦 Cache hit for image metadata: ${pHash}`);
          await job.updateProgress(50);
          
          // Update query in database
          await storage.updateQuery(queryId, {
            status: 'processing',
            pHash: pHash,
            exifData: (cachedMetadata as any).exifData,
            imageWidth: (cachedMetadata as any).width,
            imageHeight: (cachedMetadata as any).height,
            fileSize: (cachedMetadata as any).fileSize,
            mimeType: (cachedMetadata as any).format,
          });
          
          await job.updateProgress(100);
          return { success: true, cached: true, metadata: cachedMetadata };
        }
      }
      
      await job.updateProgress(20);
      
      // Analyze image based on input type
      if (filePath) {
        console.log(`📁 Analyzing uploaded file: ${filePath}`);
        metadata = await imageAnalysisService.analyzeImage(filePath);
      } else if (imageUrl) {
        console.log(`🌐 Analyzing image from URL: ${imageUrl}`);
        const result = await imageAnalysisService.analyzeImageFromUrl(imageUrl);
        metadata = result.metadata;
        buffer = result.buffer;
      } else {
        throw new Error('Neither filePath nor imageUrl provided');
      }
      
      await job.updateProgress(60);
      
      // Cache the metadata (L1 cache)
      const cacheKey = CacheKeys.imageMetadata(metadata.pHash, metadata.fileSize);
      await CacheManager.setWithTTL(cacheKey, metadata, CacheTTL.L1_PROCESS);
      
      await job.updateProgress(80);
      
      // Update query in database
      await storage.updateQuery(queryId, {
        status: 'processing',
        pHash: metadata.pHash,
        exifData: metadata.exifData,
        imageWidth: metadata.width,
        imageHeight: metadata.height,
        fileSize: metadata.fileSize,
        mimeType: metadata.format,
      });
      
      await job.updateProgress(100);
      
      console.log(`✅ Image analysis completed for query ${queryId}`);
      return { 
        success: true, 
        cached: false,
        metadata,
        queryId,
        pHash: metadata.pHash
      };
      
    } catch (error) {
      console.error(`❌ Image analysis failed for query ${queryId}:`, error);
      
      // Update query status to failed
      await storage.updateQuery(queryId, {
        status: 'failed'
      });
      
      throw error;
    }
  },
  {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
    },
    concurrency: 2, // Process 2 image analysis jobs concurrently
    limiter: {
      max: 10,
      duration: 1000, // Max 10 jobs per second
    },
  }
);

// Worker event handlers
imageAnalysisWorker.on('completed', (job, result) => {
  console.log(`✅ Image analysis job ${job.id} completed:`, result.success ? 'SUCCESS' : 'FAILED');
});

imageAnalysisWorker.on('failed', (job, err) => {
  console.error(`❌ Image analysis job ${job?.id} failed:`, err);
});

imageAnalysisWorker.on('error', (err) => {
  console.error('❌ Image analysis worker error:', err);
});

imageAnalysisWorker.on('ready', () => {
  console.log('🟢 Image analysis worker ready');
});

export { imageAnalysisWorker };
export default imageAnalysisWorker;
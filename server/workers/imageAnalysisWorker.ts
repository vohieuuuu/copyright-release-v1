import { Job } from 'bullmq';
import { ImageAnalysisJobData, JobType } from '../queue/jobQueue';
import { ImageAnalysisService } from '../services/imageAnalysis';
import { storage } from '../storage';
import { CacheManager, CacheKeys, CacheTTL } from '../config/redis';
import { createWorkerOrFallback } from '../config/queueConnection';

const imageAnalysisService = new ImageAnalysisService();

// Create worker using unified factory
async function createImageAnalysisWorker() {
  const worker = await createWorkerOrFallback(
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
  });
  
  return worker;
}

// Initialize worker (without top-level await)
let imageAnalysisWorker: any = null;

// Initialize worker asynchronously
async function initializeWorker() {
  try {
    imageAnalysisWorker = await createImageAnalysisWorker();
    
    // Setup worker event handlers safely
    if (imageAnalysisWorker && typeof imageAnalysisWorker.on === 'function') {
      imageAnalysisWorker.on('completed', (job: any, result: any) => {
        console.log(`✅ Image analysis job ${job.id} completed:`, result.success ? 'SUCCESS' : 'FAILED');
      });

      imageAnalysisWorker.on('failed', (job: any, err: any) => {
        console.error(`❌ Image analysis job ${job?.id} failed:`, err);
      });

      imageAnalysisWorker.on('error', (err: any) => {
        console.error('❌ Image analysis worker error:', err);
      });

      imageAnalysisWorker.on('ready', () => {
        console.log('🟢 Image analysis worker ready');
      });
    }
    
    console.log('✅ Image analysis worker initialized via unified factory');
  } catch (error) {
    console.error('❌ Failed to initialize image analysis worker:', error);
  }
}

// Auto-initialize
initializeWorker();


export { imageAnalysisWorker };
export default imageAnalysisWorker;
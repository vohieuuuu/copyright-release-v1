import { 
  QueueManager, 
  ImageAnalysisJobData, 
  ProviderSearchJobData, 
  MetadataJobData, 
  ScoringJobData 
} from '../queue/jobQueue';
import { storage } from '../storage';
import { CacheManager, CacheKeys } from '../config/redis';
import { nanoid } from 'nanoid';

export interface OrchestrationRequest {
  filePath?: string;
  imageUrl?: string;
  priority?: number;
  skipCache?: boolean;
}

export interface OrchestrationResult {
  queryId: string;
  status: 'processing' | 'completed' | 'failed';
  progress: number;
  estimatedTimeRemaining?: number;
  results?: {
    bestOriginal?: any;
    candidates: any[];
    confidence: number;
    metadata: any;
  };
  error?: string;
}

export class OrchestratorService {
  private activeJobs: Map<string, {
    queryId: string;
    startTime: number;
    currentStage: string;
    progress: number;
  }> = new Map();

  async orchestrateImageAnalysis(request: OrchestrationRequest): Promise<{ queryId: string; jobId: string }> {
    const queryId = nanoid();
    const jobId = nanoid();
    
    try {
      console.log(`🎼 Starting orchestration for query ${queryId}`);
      
      // Create query record in database
      const query = await storage.createQuery({
        status: 'processing',
        inputType: request.filePath ? 'upload' : 'url',
        originalUrl: request.imageUrl,
        filePath: request.filePath,
      });
      
      // Check for request collapsing if we have image URL
      if (request.imageUrl && !request.skipCache) {
        const tempPHash = this.generateTempHash(request.imageUrl);
        const shouldCollapse = await QueueManager.shouldCollapseRequest(tempPHash);
        
        if (shouldCollapse) {
          console.log(`🔗 Request collapsed for similar image: ${request.imageUrl}`);
          // Find existing result and return it
          // For now, continue with new analysis
        }
      }
      
      // Track this job
      this.activeJobs.set(jobId, {
        queryId,
        startTime: Date.now(),
        currentStage: 'image_analysis',
        progress: 0,
      });
      
      // Start the orchestration pipeline
      await this.runOrchestrationPipeline(queryId, jobId, request);
      
      return { queryId, jobId };
      
    } catch (error) {
      console.error(`❌ Orchestration startup failed for query ${queryId}:`, error);
      
      // Update query status to failed
      await storage.updateQuery(queryId, {
        status: 'failed'
      });
      
      throw error;
    }
  }

  private async runOrchestrationPipeline(queryId: string, jobId: string, request: OrchestrationRequest): Promise<void> {
    try {
      // Stage 1: Image Analysis
      console.log(`📊 Stage 1: Image Analysis for query ${queryId}`);
      this.updateJobProgress(jobId, 'image_analysis', 10);
      
      const imageAnalysisJob = await QueueManager.addImageAnalysisJob({
        queryId,
        filePath: request.filePath,
        imageUrl: request.imageUrl,
      });
      
      // Wait for image analysis to complete
      const imageResult = await this.waitForJobCompletion(imageAnalysisJob);
      if (!imageResult.success) {
        throw new Error('Image analysis failed');
      }
      
      const { metadata, pHash } = imageResult;
      
      // Stage 2: Parallel Provider Searches
      console.log(`🔍 Stage 2: Provider Searches for query ${queryId}`);
      this.updateJobProgress(jobId, 'provider_search', 30);
      
      const imageBase64 = await this.getImageAsBase64(request.filePath, request.imageUrl);
      
      // Start provider searches in parallel
      const providerJobs = await Promise.all([
        QueueManager.addProviderSearchJob({
          queryId,
          provider: 'vision',
          imageBase64,
          pHash,
        }),
        // Additional providers will be added in Phase 3
      ]);
      
      // Wait for all provider searches to complete
      const providerResults = await Promise.allSettled(
        providerJobs.map(job => this.waitForJobCompletion(job))
      );
      
      // Collect all search results
      const allResults = [];
      for (const result of providerResults) {
        if (result.status === 'fulfilled' && result.value.success) {
          allResults.push(...result.value.results);
        }
      }
      
      if (allResults.length === 0) {
        console.log(`⚠️ No search results found for query ${queryId}`);
        await storage.updateQuery(queryId, { status: 'completed' });
        this.updateJobProgress(jobId, 'completed', 100);
        return;
      }
      
      // Stage 3: Create candidates and collect metadata
      console.log(`📝 Stage 3: Metadata Collection for query ${queryId}`);
      this.updateJobProgress(jobId, 'metadata_collection', 50);
      
      const candidates = [];
      const metadataJobs = [];
      
      // Create candidate records and queue metadata collection
      for (const result of allResults.slice(0, 10)) { // Limit to top 10
        const candidate = await storage.createCandidate({
          queryId,
          url: result.url,
          domainType: 'unknown', // Will be determined by scoring
          title: result.title,
          description: result.description,
          imageWidth: result.width,
          imageHeight: result.height,
          score: 0, // Will be calculated later
          rank: 0,
        });
        
        candidates.push(candidate);
        
        // Queue metadata collection for this candidate
        const metadataJob = await QueueManager.addMetadataJob({
          queryId,
          candidateId: candidate.id,
          url: result.url,
        });
        
        metadataJobs.push(metadataJob);
      }
      
      // Wait for all metadata collection to complete
      await Promise.allSettled(
        metadataJobs.map(job => this.waitForJobCompletion(job))
      );
      
      // Stage 4: Scoring and Ranking
      console.log(`🎯 Stage 4: Scoring and Ranking for query ${queryId}`);
      this.updateJobProgress(jobId, 'scoring', 80);
      
      const scoringJob = await QueueManager.addScoringJob({
        queryId,
        candidates: candidates.map(c => ({
          id: c.id,
          url: c.url,
          metadata: {
            title: c.title,
            description: c.description,
            imageWidth: c.imageWidth,
            imageHeight: c.imageHeight,
          },
        })),
        originalMetadata: {
          exifData: metadata.exifData,
          imageSize: {
            width: metadata.width,
            height: metadata.height,
          },
        },
      });
      
      // Wait for scoring to complete
      const scoringResult = await this.waitForJobCompletion(scoringJob);
      
      // Stage 5: Complete
      console.log(`✅ Stage 5: Orchestration Complete for query ${queryId}`);
      this.updateJobProgress(jobId, 'completed', 100);
      
      // Clean up job tracking
      this.activeJobs.delete(jobId);
      
      console.log(`🎊 Orchestration pipeline completed successfully for query ${queryId}`);
      
    } catch (error) {
      console.error(`❌ Orchestration pipeline failed for query ${queryId}:`, error);
      
      // Update query status and clean up
      await storage.updateQuery(queryId, { status: 'failed' });
      this.updateJobProgress(jobId, 'failed', 0);
      this.activeJobs.delete(jobId);
      
      throw error;
    }
  }

  private async waitForJobCompletion(job: any, timeout: number = 120000): Promise<any> {
    return new Promise((resolve, reject) => {
      const jobId = job.id;
      let completed = false;
      
      // Timeout handling
      const timeoutId = setTimeout(() => {
        if (!completed) {
          completed = true;
          reject(new Error(`Job ${jobId} timed out after ${timeout}ms`));
        }
      }, timeout);
      
      // Poll for job completion
      const pollInterval = setInterval(async () => {
        try {
          const state = await job.getState();
          
          if (state === 'completed') {
            completed = true;
            clearInterval(pollInterval);
            clearTimeout(timeoutId);
            
            const result = job.returnvalue;
            resolve(result);
          } else if (state === 'failed') {
            completed = true;
            clearInterval(pollInterval);
            clearTimeout(timeoutId);
            
            const error = job.failedReason;
            reject(new Error(`Job ${jobId} failed: ${error}`));
          }
        } catch (error) {
          // Ignore polling errors and continue
        }
      }, 1000); // Poll every second
    });
  }

  private updateJobProgress(jobId: string, stage: string, progress: number): void {
    const job = this.activeJobs.get(jobId);
    if (job) {
      job.currentStage = stage;
      job.progress = progress;
    }
  }

  async getJobStatus(jobId: string): Promise<OrchestrationResult | null> {
    const job = this.activeJobs.get(jobId);
    if (!job) {
      return null;
    }
    
    const query = await storage.getQuery(job.queryId);
    if (!query) {
      return null;
    }
    
    // Get candidates if completed
    let results;
    if (query.status === 'completed') {
      const candidates = await storage.getCandidatesByQuery(job.queryId);
      const bestOriginal = candidates[0]; // Highest scored candidate
      
      results = {
        bestOriginal: bestOriginal ? {
          url: bestOriginal.url,
          score: bestOriginal.score,
          domainType: bestOriginal.domainType,
          title: bestOriginal.title,
          confidence: Math.min(bestOriginal.score * 100, 100),
        } : null,
        candidates: candidates.slice(0, 5), // Top 5 candidates
        confidence: bestOriginal?.score || 0,
        metadata: {
          width: query.imageWidth,
          height: query.imageHeight,
          pHash: query.pHash,
          exifData: query.exifData,
        },
      };
    }
    
    return {
      queryId: job.queryId,
      status: query.status as any,
      progress: job.progress,
      estimatedTimeRemaining: this.calculateETA(job),
      results,
    };
  }

  private calculateETA(job: { startTime: number; progress: number }): number {
    if (job.progress <= 0) return 0;
    
    const elapsed = Date.now() - job.startTime;
    const rate = job.progress / elapsed;
    const remaining = (100 - job.progress) / rate;
    
    return Math.round(remaining / 1000); // Return in seconds
  }

  private generateTempHash(input: string): string {
    const crypto = require('crypto');
    return crypto.createHash('sha256').update(input).digest('hex').substring(0, 16);
  }

  private async getImageAsBase64(filePath?: string, imageUrl?: string): Promise<string> {
    if (filePath) {
      const fs = require('fs');
      const buffer = fs.readFileSync(filePath);
      return buffer.toString('base64');
    } else if (imageUrl) {
      // This would be handled by the image analysis service
      throw new Error('URL to base64 conversion should be handled by ImageAnalysisService');
    } else {
      throw new Error('No image source provided');
    }
  }

  // Cleanup and monitoring methods
  async getSystemStats() {
    const queueStats = await QueueManager.getQueueStats();
    const activeJobCount = this.activeJobs.size;
    
    return {
      ...queueStats,
      activeOrchestrations: activeJobCount,
      activeJobs: Array.from(this.activeJobs.values()).map(job => ({
        queryId: job.queryId,
        stage: job.currentStage,
        progress: job.progress,
        runtime: Date.now() - job.startTime,
      })),
    };
  }

  async cleanup() {
    // Clean up old jobs and queue
    await QueueManager.cleanupQueues();
    
    // Clear stale job tracking
    const now = Date.now();
    Array.from(this.activeJobs.entries()).forEach(([jobId, job]) => {
      if (now - job.startTime > 300000) { // 5 minutes
        this.activeJobs.delete(jobId);
      }
    });
  }
}

export const orchestratorService = new OrchestratorService();
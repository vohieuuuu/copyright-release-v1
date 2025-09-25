import { Worker, Job } from 'bullmq';
import { MetadataJobData } from '../queue/jobQueue';
import { MetadataCollectorService } from '../services/metadataCollector';
import { storage } from '../storage';

const metadataService = new MetadataCollectorService();

// Worker for metadata collection from URLs
const metadataWorker = new Worker(
  'metadata-collection',
  async (job: Job<MetadataJobData>) => {
    const { queryId, candidateId, url, useHeadless = false } = job.data;
    
    try {
      console.log(`🔍 Processing metadata collection job ${job.id} for candidate ${candidateId}`);
      
      // Update job progress
      await job.updateProgress(20);
      
      // Collect metadata from the URL
      const metadata = await metadataService.collectMetadata(url);
      
      await job.updateProgress(60);
      
      // Create evidence records for the collected data
      const evidenceRecords = [];
      
      // Web metadata evidence
      if (metadata.publishedTime || metadata.title || metadata.description) {
        evidenceRecords.push({
          candidateId,
          source: 'meta',
          data: {
            title: metadata.title,
            description: metadata.description,
            publishedTime: metadata.publishedTime,
            modifiedTime: metadata.modifiedTime,
            author: metadata.author,
            copyright: metadata.copyright,
          },
          sha256Hash: generateSHA256(JSON.stringify({
            url,
            title: metadata.title,
            publishedTime: metadata.publishedTime,
          })),
        });
      }
      
      // Wayback Machine evidence
      if (metadata.waybackFirstSeen) {
        evidenceRecords.push({
          candidateId,
          source: 'wayback',
          data: {
            firstSeen: metadata.waybackFirstSeen,
            url: url,
          },
          sha256Hash: generateSHA256(`wayback:${url}:${metadata.waybackFirstSeen}`),
        });
      }
      
      // RSS/Atom evidence
      if (metadata.rssData) {
        evidenceRecords.push({
          candidateId,
          source: 'rss',
          data: metadata.rssData,
          sha256Hash: generateSHA256(JSON.stringify(metadata.rssData)),
        });
      }
      
      // HTTP headers evidence (if available)
      if (metadata.lastModified) {
        evidenceRecords.push({
          candidateId,
          source: 'http_header',
          data: {
            lastModified: metadata.lastModified,
            url: url,
          },
          sha256Hash: generateSHA256(`header:${url}:${metadata.lastModified}`),
        });
      }
      
      await job.updateProgress(80);
      
      // Save evidence to database
      for (const evidence of evidenceRecords) {
        await storage.createEvidence(evidence);
      }
      
      // Update candidate with dates and metadata
      const dates = extractDatesFromMetadata(metadata);
      await storage.updateCandidate(candidateId, {
        dates: dates,
        title: metadata.title,
        description: metadata.description,
      });
      
      await job.updateProgress(100);
      
      console.log(`✅ Metadata collection completed for candidate ${candidateId}`);
      
      return {
        success: true,
        candidateId,
        metadata,
        evidenceCount: evidenceRecords.length,
        dates,
        queryId
      };
      
    } catch (error) {
      console.error(`❌ Metadata collection failed for candidate ${candidateId}:`, error);
      
      // Still create a basic evidence record even if collection partially failed
      try {
        await storage.createEvidence({
          candidateId,
          source: 'meta',
          data: {
            url: url,
            error: error instanceof Error ? error.message : 'Collection failed',
            attempted: new Date().toISOString(),
          },
          sha256Hash: generateSHA256(`error:${url}:${Date.now()}`),
        });
      } catch (dbError) {
        console.error('Failed to save error evidence:', dbError);
      }
      
      return {
        success: false,
        candidateId,
        error: error instanceof Error ? error.message : 'Unknown error',
        queryId
      };
    }
  },
  {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
    },
    concurrency: 5, // Process 5 metadata collection jobs concurrently
    limiter: {
      max: 15,
      duration: 1000, // Max 15 jobs per second
    },
  }
);

// Helper function to generate SHA-256 hash
function generateSHA256(data: string): string {
  const crypto = require('crypto');
  return crypto.createHash('sha256').update(data).digest('hex');
}

// Extract and normalize dates from metadata
function extractDatesFromMetadata(metadata: any): Record<string, string> {
  const dates: Record<string, string> = {};
  
  // Convert timestamps to Asia/Bangkok timezone
  const toLocalTime = (dateStr: string): string => {
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      
      // Convert to Asia/Bangkok (UTC+7)
      const localDate = new Date(date.getTime() + (7 * 60 * 60 * 1000));
      return localDate.toISOString();
    } catch {
      return dateStr;
    }
  };
  
  if (metadata.publishedTime) {
    dates.meta_published = toLocalTime(metadata.publishedTime);
  }
  
  if (metadata.modifiedTime) {
    dates.meta_modified = toLocalTime(metadata.modifiedTime);
  }
  
  if (metadata.lastModified) {
    dates.http_last_modified = toLocalTime(metadata.lastModified);
  }
  
  if (metadata.waybackFirstSeen) {
    dates.wayback_first = toLocalTime(metadata.waybackFirstSeen);
  }
  
  if (metadata.rssData?.pubDate) {
    dates.rss_pubdate = toLocalTime(metadata.rssData.pubDate);
  }
  
  if (metadata.rssData?.updated) {
    dates.rss_updated = toLocalTime(metadata.rssData.updated);
  }
  
  return dates;
}

// Worker event handlers
metadataWorker.on('completed', (job, result) => {
  if (result.success) {
    console.log(`✅ Metadata job ${job.id} completed: ${result.evidenceCount} evidence records`);
  } else {
    console.log(`⚠️ Metadata job ${job.id} partially failed: ${result.error}`);
  }
});

metadataWorker.on('failed', (job, err) => {
  console.error(`❌ Metadata job ${job?.id} failed:`, err);
});

metadataWorker.on('error', (err) => {
  console.error('❌ Metadata worker error:', err);
});

metadataWorker.on('ready', () => {
  console.log('🟢 Metadata worker ready');
});

export { metadataWorker };
export default metadataWorker;
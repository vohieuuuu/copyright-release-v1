import { Worker, Job } from 'bullmq';
import { ScoringJobData } from '../queue/jobQueue';
import { ScoringEngine, DomainType } from '../services/scoringEngine';
import { storage } from '../storage';

const scoringEngine = new ScoringEngine();

// Worker for calculating scores and ranking candidates
const scoringWorker = new Worker(
  'scoring-calculation',
  async (job: Job<ScoringJobData>) => {
    const { queryId, candidates, originalMetadata } = job.data;
    
    try {
      console.log(`🔍 Processing scoring job ${job.id} for query ${queryId} with ${candidates.length} candidates`);
      
      // Update job progress
      await job.updateProgress(10);
      
      const scoredCandidates = [];
      
      // Score each candidate
      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        await job.updateProgress(20 + (60 * i / candidates.length));
        
        try {
          // Get evidence and dates for this candidate
          const evidenceRecords = await storage.getEvidenceByCandidate(candidate.id);
          const candidateData = await storage.getCandidate(candidate.id);
          
          if (!candidateData) {
            console.warn(`Candidate ${candidate.id} not found, skipping`);
            continue;
          }
          
          // Prepare metadata for scoring
          const metadata = {
            url: candidate.url,
            ...candidate.metadata,
            evidence: evidenceRecords,
            dates: candidateData.dates || {},
          };
          
          // Calculate score using scoring engine
          const scored = scoringEngine.scoreCandidate(
            candidate.url,
            metadata,
            originalMetadata.exifData,
            originalMetadata.imageSize
          );
          
          scoredCandidates.push({
            id: candidate.id,
            ...scored,
            evidenceCount: evidenceRecords.length,
          });
          
        } catch (error) {
          console.error(`Error scoring candidate ${candidate.id}:`, error);
          
          // Add candidate with minimal score if scoring fails
          scoredCandidates.push({
            id: candidate.id,
            url: candidate.url,
            domainType: DomainType.UNKNOWN,
            score: 0.1,
            confidence: 0.1,
            dates: {},
            evidence: [],
            rationale: 'Scoring failed: ' + (error instanceof Error ? error.message : 'Unknown error'),
            evidenceCount: 0,
          });
        }
      }
      
      await job.updateProgress(80);
      
      // Sort candidates by score (highest first)
      scoredCandidates.sort((a, b) => b.score - a.score);
      
      // Update candidates in database with scores and ranks
      for (let i = 0; i < scoredCandidates.length; i++) {
        const candidate = scoredCandidates[i];
        
        await storage.updateCandidate(candidate.id, {
          score: candidate.score,
          rank: i + 1,
          domainType: candidate.domainType,
          evidence: candidate.evidence,
        });
      }
      
      // Determine the best original source
      const bestCandidate = scoredCandidates[0];
      const isHighConfidence = bestCandidate && bestCandidate.confidence > 0.7 && bestCandidate.score > 0.6;
      
      // Update query with completion status
      await storage.updateQuery(queryId, {
        status: 'completed',
        processingTimeMs: Date.now() - (job.timestamp || Date.now()),
      });
      
      await job.updateProgress(100);
      
      console.log(`✅ Scoring completed for query ${queryId}: best candidate score ${bestCandidate?.score}`);
      
      return {
        success: true,
        queryId,
        candidateCount: scoredCandidates.length,
        bestCandidate: bestCandidate ? {
          id: bestCandidate.id,
          url: bestCandidate.url,
          score: bestCandidate.score,
          confidence: bestCandidate.confidence,
          domainType: bestCandidate.domainType,
        } : null,
        isHighConfidence,
        avgScore: scoredCandidates.reduce((sum, c) => sum + c.score, 0) / scoredCandidates.length,
      };
      
    } catch (error) {
      console.error(`❌ Scoring failed for query ${queryId}:`, error);
      
      // Update query status to failed
      await storage.updateQuery(queryId, {
        status: 'failed',
      });
      
      return {
        success: false,
        queryId,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  },
  {
    connection: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379'),
      password: process.env.REDIS_PASSWORD || undefined,
    },
    concurrency: 2, // Process 2 scoring jobs concurrently
    limiter: {
      max: 5,
      duration: 1000, // Max 5 jobs per second
    },
  }
);

// Worker event handlers
scoringWorker.on('completed', (job, result) => {
  if (result.success) {
    console.log(`✅ Scoring job ${job.id} completed: ${result.candidateCount} candidates scored`);
  } else {
    console.log(`⚠️ Scoring job ${job.id} failed: ${result.error}`);
  }
});

scoringWorker.on('failed', (job, err) => {
  console.error(`❌ Scoring job ${job?.id} failed:`, err);
});

scoringWorker.on('error', (err) => {
  console.error('❌ Scoring worker error:', err);
});

scoringWorker.on('ready', () => {
  console.log('🟢 Scoring worker ready');
});

export { scoringWorker };
export default scoringWorker;
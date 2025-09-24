export interface ImageMetadata {
  width: number;
  height: number;
  format: string;
  fileSize: number;
  pHash: string;
  exifData: Record<string, any>;
}

export interface Candidate {
  url: string;
  domainType: string;
  imageSize: [number, number] | null;
  dates: Record<string, string>;
  evidence: string[];
  score: number;
  title?: string;
  description?: string;
}

export interface BestOriginal {
  url: string;
  firstSeenDateUtc: string | null;
  firstSeenDateLocal: string | null;
  confidence: number;
  rationale: string;
  domainType: string;
  evidence: string[];
}

export interface AnalysisResult {
  queryId: string;
  query: {
    pHash: string;
    exif: Record<string, any>;
    size: [number, number];
  };
  candidates: Candidate[];
  bestOriginal: BestOriginal | null;
  warnings: string[];
  processingMs: number;
}

export interface UploadResult {
  uploadId: string;
  metadata: ImageMetadata;
}

export interface AnalysisProgress {
  step: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  message: string;
}

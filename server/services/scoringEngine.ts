import { URL } from 'url';
import { CollectedMetadata } from './metadataCollector';

export enum DomainType {
  STOCK = 'stock',
  AUTHOR = 'author', 
  PORTFOLIO = 'portfolio',
  NEWS = 'news',
  SOCIAL = 'social',
  AGGREGATOR = 'aggregator',
  UNKNOWN = 'unknown'
}

export interface ScoredCandidate {
  url: string;
  domainType: DomainType;
  score: number;
  confidence: number;
  dates: Record<string, string>;
  evidence: string[];
  rationale: string;
  imageWidth?: number;
  imageHeight?: number;
  title?: string;
  description?: string;
}

export class ScoringEngine {
  private readonly domainMappings = {
    [DomainType.STOCK]: [
      'shutterstock.com', 'adobe.com', 'gettyimages.com', 'istockphoto.com',
      'stockphoto.com', 'depositphotos.com', '123rf.com', 'dreamstime.com'
    ],
    [DomainType.PORTFOLIO]: [
      'behance.net', 'dribbble.com', 'artstation.com', '500px.com', 'flickr.com',
      'deviantart.com', 'portfolio.adobe.com'
    ],
    [DomainType.NEWS]: [
      'bbc.com', 'cnn.com', 'reuters.com', 'ap.org', 'bloomberg.com',
      'theguardian.com', 'nytimes.com', 'wsj.com'
    ],
    [DomainType.SOCIAL]: [
      'facebook.com', 'instagram.com', 'twitter.com', 'x.com', 'tiktok.com',
      'pinterest.com', 'linkedin.com', 'reddit.com'
    ],
    [DomainType.AGGREGATOR]: [
      'wallhaven.cc', 'wallpaper.com', 'unsplash.com', 'pexels.com',
      'pixabay.com', 'imgur.com'
    ]
  };

  private readonly domainScores = {
    [DomainType.STOCK]: 1.0,
    [DomainType.AUTHOR]: 0.95,
    [DomainType.PORTFOLIO]: 0.9,
    [DomainType.NEWS]: 0.75,
    [DomainType.SOCIAL]: 0.6,
    [DomainType.AGGREGATOR]: 0.4,
    [DomainType.UNKNOWN]: 0.3
  };

  scoreCandidate(
    url: string, 
    metadata: CollectedMetadata,
    exifData?: Record<string, any>,
    imageSize?: { width: number; height: number }
  ): ScoredCandidate {
    const domainType = this.classifyDomain(url);
    const dates = this.extractDates(metadata);
    const evidence = this.collectEvidence(metadata);
    
    // Calculate component scores
    const domainScore = this.domainScores[domainType];
    const timeScore = this.calculateTimeScore(dates, exifData);
    const consistencyScore = this.calculateConsistencyScore(dates, exifData);
    const resolutionScore = this.calculateResolutionScore(imageSize);
    const evidenceScore = this.calculateEvidenceScore(evidence);
    
    // Apply penalties
    const penalties = this.calculatePenalties(url, metadata, domainType);
    
    // Weighted score calculation
    const score = Math.max(0, Math.min(1, 
      0.3 * domainScore +
      0.25 * timeScore + 
      0.2 * consistencyScore +
      0.1 * resolutionScore +
      0.15 * evidenceScore -
      penalties
    ));
    
    const confidence = this.calculateConfidence(score, evidence.length);
    const rationale = this.generateRationale(domainType, dates, evidence, exifData);
    
    return {
      url,
      domainType,
      score,
      confidence,
      dates,
      evidence,
      rationale,
      imageWidth: imageSize?.width,
      imageHeight: imageSize?.height,
      title: metadata.title,
      description: metadata.description
    };
  }

  scoreMultipleCandidates(
    candidates: Array<{ url: string; metadata: CollectedMetadata; imageSize?: { width: number; height: number } }>,
    exifData?: Record<string, any>
  ): ScoredCandidate[] {
    const scored = candidates.map(candidate => 
      this.scoreCandidate(candidate.url, candidate.metadata, exifData, candidate.imageSize)
    );
    
    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);
    
    // Adjust confidence based on score differences
    if (scored.length > 1) {
      const topScore = scored[0].score;
      const secondScore = scored[1]?.score || 0;
      const scoreDiff = topScore - secondScore;
      
      // Boost confidence if there's a clear winner
      if (scoreDiff > 0.2) {
        scored[0].confidence = Math.min(1, scored[0].confidence + 0.1);
      }
    }
    
    return scored;
  }

  private classifyDomain(url: string): DomainType {
    try {
      const hostname = new URL(url).hostname.toLowerCase();
      
      for (const [type, domains] of Object.entries(this.domainMappings)) {
        if (domains.some(domain => hostname.includes(domain))) {
          return type as DomainType;
        }
      }
      
      // Check if it might be an author domain (personal/portfolio site)
      if (this.isLikelyAuthorDomain(hostname)) {
        return DomainType.AUTHOR;
      }
      
      return DomainType.UNKNOWN;
    } catch (error) {
      return DomainType.UNKNOWN;
    }
  }

  private isLikelyAuthorDomain(hostname: string): boolean {
    // Simple heuristics to identify personal/author domains
    const authorIndicators = [
      'photography', 'photo', 'portfolio', 'gallery', 'studio',
      'artist', 'creative', 'design', 'art'
    ];
    
    return authorIndicators.some(indicator => hostname.includes(indicator)) ||
           (hostname.split('.').length === 2 && !hostname.includes('www'));
  }

  private extractDates(metadata: CollectedMetadata): Record<string, string> {
    const dates: Record<string, string> = {};
    
    if (metadata.publishedTime) {
      dates.meta_published = metadata.publishedTime;
    }
    if (metadata.modifiedTime) {
      dates.meta_modified = metadata.modifiedTime;
    }
    if (metadata.lastModified) {
      dates.http_last_modified = metadata.lastModified;
    }
    if (metadata.waybackFirstSeen) {
      dates.wayback_first_seen = metadata.waybackFirstSeen;
    }
    if (metadata.rssData?.pubDate) {
      dates.rss_pub_date = metadata.rssData.pubDate;
    }
    if (metadata.rssData?.updated) {
      dates.rss_updated = metadata.rssData.updated;
    }
    
    return dates;
  }

  private collectEvidence(metadata: CollectedMetadata): string[] {
    const evidence: string[] = [];
    
    if (metadata.publishedTime) evidence.push('meta');
    if (metadata.waybackFirstSeen) evidence.push('wayback');
    if (metadata.rssData?.pubDate) evidence.push('rss');
    if (metadata.lastModified) evidence.push('http_header');
    if (metadata.copyright || metadata.author) evidence.push('copyright');
    
    return evidence;
  }

  private calculateTimeScore(dates: Record<string, string>, exifData?: Record<string, any>): number {
    const dateValues = Object.values(dates);
    if (dateValues.length === 0) return 0;
    
    try {
      const timestamps = dateValues
        .map(date => new Date(date).getTime())
        .filter(ts => !isNaN(ts));
      
      if (timestamps.length === 0) return 0;
      
      const earliestTime = Math.min(...timestamps);
      const now = Date.now();
      
      // Earlier dates get higher scores (normalized)
      const ageInDays = (now - earliestTime) / (1000 * 60 * 60 * 24);
      return Math.max(0, Math.min(1, 1 - (ageInDays / 3650))); // Normalize over 10 years
    } catch (error) {
      return 0;
    }
  }

  private calculateConsistencyScore(dates: Record<string, string>, exifData?: Record<string, any>): number {
    let score = 0;
    const dateValues = Object.values(dates);
    
    if (dateValues.length >= 2) {
      // Check if multiple sources agree on the date (within 72 hours)
      try {
        const timestamps = dateValues.map(date => new Date(date).getTime());
        const maxDiff = Math.max(...timestamps) - Math.min(...timestamps);
        const hoursDiff = maxDiff / (1000 * 60 * 60);
        
        if (hoursDiff <= 72) {
          score += 0.2; // Multiple sources agree
        }
      } catch (error) {
        // Ignore parsing errors
      }
    }
    
    // Check consistency with EXIF date
    if (exifData?.DateTimeOriginal && dateValues.length > 0) {
      try {
        const exifTime = new Date(exifData.DateTimeOriginal).getTime();
        const webTime = new Date(dateValues[0]).getTime();
        const hoursDiff = Math.abs(exifTime - webTime) / (1000 * 60 * 60);
        
        if (hoursDiff <= 72) {
          score += 0.1; // Consistent with EXIF
        }
      } catch (error) {
        // Ignore parsing errors
      }
    }
    
    return Math.min(1, score);
  }

  private calculateResolutionScore(imageSize?: { width: number; height: number }): number {
    if (!imageSize) return 0;
    
    const pixels = imageSize.width * imageSize.height;
    
    // Higher resolution gets higher score (normalized)
    if (pixels >= 2073600) return 1; // >= 1920x1080
    if (pixels >= 921600) return 0.8;  // >= 1280x720
    if (pixels >= 307200) return 0.6;  // >= 640x480
    if (pixels >= 76800) return 0.4;   // >= 320x240
    return 0.2;
  }

  private calculateEvidenceScore(evidence: string[]): number {
    let score = 0;
    
    if (evidence.includes('wayback')) score += 0.4;
    if (evidence.includes('meta')) score += 0.3;
    if (evidence.includes('rss')) score += 0.2;
    if (evidence.includes('http_header')) score += 0.1;
    if (evidence.includes('copyright')) score += 0.2;
    
    return Math.min(1, score);
  }

  private calculatePenalties(url: string, metadata: CollectedMetadata, domainType: DomainType): number {
    let penalties = 0;
    
    // Penalty for aggregator domains
    if (domainType === DomainType.AGGREGATOR) {
      penalties += 0.3;
    }
    
    // Penalty for unknown domains
    if (domainType === DomainType.UNKNOWN) {
      penalties += 0.2;
    }
    
    // Penalty for social media (likely reposts)
    if (domainType === DomainType.SOCIAL) {
      penalties += 0.1;
    }
    
    // Penalty for "repost" indicators in content
    const content = (metadata.title || '') + ' ' + (metadata.description || '');
    if (/repost|re-post|shared|via/i.test(content)) {
      penalties += 0.1;
    }
    
    return penalties;
  }

  private calculateConfidence(score: number, evidenceCount: number): number {
    let confidence = score;
    
    // Boost confidence with more evidence
    if (evidenceCount >= 3) confidence += 0.1;
    else if (evidenceCount >= 2) confidence += 0.05;
    
    return Math.min(1, confidence);
  }

  private generateRationale(
    domainType: DomainType, 
    dates: Record<string, string>,
    evidence: string[],
    exifData?: Record<string, any>
  ): string {
    const parts: string[] = [];
    
    // Domain type rationale
    switch (domainType) {
      case DomainType.STOCK:
        parts.push('stock photo domain');
        break;
      case DomainType.AUTHOR:
        parts.push('author domain');
        break;
      case DomainType.PORTFOLIO:
        parts.push('portfolio platform');
        break;
      case DomainType.NEWS:
        parts.push('news outlet');
        break;
      case DomainType.SOCIAL:
        parts.push('social media platform');
        break;
      default:
        parts.push('domain classification');
    }
    
    // Date rationale
    const dateEntries = Object.entries(dates);
    if (dateEntries.length > 0) {
      const earliestDate = dateEntries.reduce((earliest, [key, date]) => {
        const time = new Date(date).getTime();
        return time < new Date(earliest[1]).getTime() ? [key, date] : earliest;
      });
      parts.push(`earliest ${earliestDate[0].replace('_', ' ')} date`);
    }
    
    // Evidence rationale
    if (evidence.length >= 2) {
      parts.push(`corroborated by ${evidence.join(' & ')}`);
    }
    
    // EXIF consistency
    if (exifData?.DateTimeOriginal && evidence.length > 0) {
      try {
        const exifTime = new Date(exifData.DateTimeOriginal).getTime();
        const webTime = Object.values(dates)[0] ? new Date(Object.values(dates)[0]).getTime() : 0;
        const hoursDiff = Math.abs(exifTime - webTime) / (1000 * 60 * 60);
        
        if (hoursDiff <= 72) {
          parts.push('consistent with EXIF data');
        }
      } catch (error) {
        // Ignore
      }
    }
    
    return parts.join(' + ');
  }
}

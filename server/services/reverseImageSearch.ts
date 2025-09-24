import axios from 'axios';

export interface SearchResult {
  url: string;
  title?: string;
  description?: string;
  imageUrl?: string;
  width?: number;
  height?: number;
}

export interface VisionWebDetectionResult {
  webEntities: Array<{
    entityId?: string;
    score: number;
    description?: string;
  }>;
  fullMatchingImages: Array<{
    url: string;
  }>;
  partialMatchingImages: Array<{
    url: string;
  }>;
  pagesWithMatchingImages: Array<{
    url: string;
    pageTitle?: string;
  }>;
  visuallySimilarImages: Array<{
    url: string;
  }>;
}

export class ReverseImageSearchService {
  private readonly visionApiKey: string;
  
  constructor() {
    this.visionApiKey = process.env.GOOGLE_VISION_API_KEY || process.env.VISION_API_KEY || '';
    if (!this.visionApiKey) {
      console.warn('Google Vision API key not found. Reverse image search will be limited.');
    }
  }

  async searchWithGoogleVision(imageBase64: string): Promise<SearchResult[]> {
    if (!this.visionApiKey) {
      throw new Error('Google Vision API key not configured');
    }

    try {
      const response = await axios.post(
        `https://vision.googleapis.com/v1/images:annotate?key=${this.visionApiKey}`,
        {
          requests: [
            {
              image: {
                content: imageBase64
              },
              features: [
                {
                  type: 'WEB_DETECTION',
                  maxResults: 50
                }
              ]
            }
          ]
        },
        {
          timeout: 10000,
          headers: {
            'Content-Type': 'application/json'
          }
        }
      );

      const webDetection = response.data.responses[0]?.webDetection;
      if (!webDetection) {
        return [];
      }

      const results: SearchResult[] = [];

      // Add full matching images
      if (webDetection.fullMatchingImages) {
        for (const match of webDetection.fullMatchingImages) {
          results.push({
            url: match.url,
            imageUrl: match.url
          });
        }
      }

      // Add pages with matching images
      if (webDetection.pagesWithMatchingImages) {
        for (const page of webDetection.pagesWithMatchingImages) {
          results.push({
            url: page.url,
            title: page.pageTitle
          });
        }
      }

      // Add partial matching images
      if (webDetection.partialMatchingImages) {
        for (const match of webDetection.partialMatchingImages.slice(0, 10)) {
          results.push({
            url: match.url,
            imageUrl: match.url
          });
        }
      }

      return results;
    } catch (error) {
      console.error('Google Vision API error:', error);
      if (axios.isAxiosError(error) && error.response?.status === 403) {
        throw new Error('Google Vision API quota exceeded or invalid key');
      }
      throw new Error('Failed to perform reverse image search');
    }
  }

  async searchWithImageBuffer(buffer: Buffer): Promise<SearchResult[]> {
    const base64 = buffer.toString('base64');
    return this.searchWithGoogleVision(base64);
  }

  async searchWithImageUrl(imageUrl: string): Promise<SearchResult[]> {
    try {
      const response = await fetch(imageUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.statusText}`);
      }
      
      const buffer = Buffer.from(await response.arrayBuffer());
      return this.searchWithImageBuffer(buffer);
    } catch (error) {
      console.error('Error fetching image for search:', error);
      throw new Error('Failed to fetch image for reverse search');
    }
  }
}

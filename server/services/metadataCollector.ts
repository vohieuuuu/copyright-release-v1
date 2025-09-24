import axios from 'axios';
import * as cheerio from 'cheerio';
import { URL } from 'url';

export interface CollectedMetadata {
  url: string;
  title?: string;
  description?: string;
  publishedTime?: string;
  modifiedTime?: string;
  author?: string;
  copyright?: string;
  lastModified?: string;
  waybackFirstSeen?: string;
  rssData?: {
    pubDate?: string;
    updated?: string;
  };
}

export class MetadataCollectorService {
  private readonly waybackApiUrl = 'https://web.archive.org/cdx/search/cdx';
  
  async collectMetadata(url: string): Promise<CollectedMetadata> {
    const metadata: CollectedMetadata = { url };
    
    try {
      // Collect web page metadata
      const webData = await this.scrapeWebMetadata(url);
      Object.assign(metadata, webData);
      
      // Collect Wayback Machine data
      const waybackData = await this.getWaybackData(url);
      if (waybackData) {
        metadata.waybackFirstSeen = waybackData;
      }
      
      // Try to find and collect RSS data
      const rssData = await this.collectRssData(url);
      if (rssData) {
        metadata.rssData = rssData;
      }
      
    } catch (error) {
      console.error(`Error collecting metadata for ${url}:`, error);
    }
    
    return metadata;
  }

  private async scrapeWebMetadata(url: string): Promise<Partial<CollectedMetadata>> {
    try {
      const response = await axios.get(url, {
        timeout: 8000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; ImageOriginBot/1.0; +https://imageorigin.com/bot)'
        }
      });
      
      const $ = cheerio.load(response.data);
      const metadata: Partial<CollectedMetadata> = {};
      
      // Extract title
      metadata.title = $('meta[property="og:title"]').attr('content') || 
                      $('meta[name="twitter:title"]').attr('content') ||
                      $('title').text().trim();
      
      // Extract description
      metadata.description = $('meta[property="og:description"]').attr('content') || 
                           $('meta[name="description"]').attr('content') ||
                           $('meta[name="twitter:description"]').attr('content');
      
      // Extract published time
      metadata.publishedTime = $('meta[property="article:published_time"]').attr('content') ||
                              $('meta[property="og:updated_time"]').attr('content') ||
                              $('meta[name="datePublished"]').attr('content') ||
                              $('meta[itemprop="datePublished"]').attr('content') ||
                              $('time[datetime]').attr('datetime');
      
      // Extract author
      metadata.author = $('meta[name="author"]').attr('content') ||
                       $('meta[property="article:author"]').attr('content') ||
                       $('meta[name="creator"]').attr('content');
      
      // Extract copyright
      metadata.copyright = $('meta[name="copyright"]').attr('content') ||
                          $('meta[name="rights"]').attr('content');
      
      // Try to extract date from URL or content
      if (!metadata.publishedTime) {
        metadata.publishedTime = this.extractDateFromContent(response.data, url);
      }
      
      // Get Last-Modified header
      if (response.headers['last-modified']) {
        metadata.lastModified = response.headers['last-modified'];
      }
      
      return metadata;
    } catch (error) {
      console.error(`Error scraping ${url}:`, error);
      return {};
    }
  }

  private async getWaybackData(url: string): Promise<string | null> {
    try {
      const response = await axios.get(this.waybackApiUrl, {
        params: {
          url: url,
          output: 'json',
          limit: 1,
          sort: 'timestamp',
          filter: 'statuscode:200'
        },
        timeout: 6000
      });
      
      if (response.data && response.data.length > 1) {
        const firstSnapshot = response.data[1]; // First row is headers
        const timestamp = firstSnapshot[1];
        
        // Convert Wayback timestamp to ISO format
        if (timestamp && timestamp.length >= 14) {
          const year = timestamp.substring(0, 4);
          const month = timestamp.substring(4, 6);
          const day = timestamp.substring(6, 8);
          const hour = timestamp.substring(8, 10);
          const minute = timestamp.substring(10, 12);
          const second = timestamp.substring(12, 14);
          
          return `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
        }
      }
      
      return null;
    } catch (error) {
      console.error(`Error getting Wayback data for ${url}:`, error);
      return null;
    }
  }

  private async collectRssData(url: string): Promise<{ pubDate?: string; updated?: string } | null> {
    try {
      const domain = new URL(url).hostname;
      const rssUrls = [
        `https://${domain}/rss.xml`,
        `https://${domain}/feed.xml`,
        `https://${domain}/feed/`,
        `https://${domain}/rss/`,
        `https://${domain}/feeds/all.atom.xml`,
      ];
      
      for (const rssUrl of rssUrls) {
        try {
          const response = await axios.get(rssUrl, {
            timeout: 5000,
            headers: {
              'Accept': 'application/rss+xml, application/atom+xml, text/xml'
            }
          });
          
          const $ = cheerio.load(response.data, { xmlMode: true });
          
          // Look for items that might reference our URL
          const items = $('item, entry');
          for (let i = 0; i < items.length; i++) {
            const item = $(items[i]);
            const link = item.find('link').text() || item.find('link').attr('href');
            
            if (link && (link.includes(url) || url.includes(link))) {
              const pubDate = item.find('pubDate').text() || item.find('published').text();
              const updated = item.find('updated').text();
              
              return {
                pubDate: pubDate || undefined,
                updated: updated || undefined
              };
            }
          }
          
          // If we found the RSS feed but no specific match, break to avoid checking other URLs
          break;
        } catch (rssError) {
          // Continue to next RSS URL
          continue;
        }
      }
      
      return null;
    } catch (error) {
      console.error(`Error collecting RSS data for ${url}:`, error);
      return null;
    }
  }

  private extractDateFromContent(html: string, url: string): string | undefined {
    // Try to extract date from URL path
    const urlDateMatch = url.match(/\/(\d{4})\/(\d{1,2})\/(\d{1,2})\//);
    if (urlDateMatch) {
      const [, year, month, day] = urlDateMatch;
      return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    }
    
    // Try to extract date from content using regex
    const datePatterns = [
      /(\d{4})-(\d{1,2})-(\d{1,2})T(\d{1,2}):(\d{1,2}):(\d{1,2})/,
      /(\d{1,2})\/(\d{1,2})\/(\d{4})/,
      /(\d{1,2})-(\d{1,2})-(\d{4})/,
    ];
    
    for (const pattern of datePatterns) {
      const match = html.match(pattern);
      if (match) {
        try {
          const date = new Date(match[0]);
          if (!isNaN(date.getTime())) {
            return date.toISOString();
          }
        } catch (error) {
          continue;
        }
      }
    }
    
    return undefined;
  }
}

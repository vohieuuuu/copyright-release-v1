import sharp from 'sharp';
import ExifReader from 'exifreader';
import crypto from 'crypto';
import { readFile } from 'fs/promises';

export interface ImageMetadata {
  width: number;
  height: number;
  format: string;
  fileSize: number;
  pHash: string;
  exifData: Record<string, any>;
}

export class ImageAnalysisService {
  async analyzeImage(filePath: string): Promise<ImageMetadata> {
    try {
      const buffer = await readFile(filePath);
      
      // Get image metadata with Sharp
      const metadata = await sharp(buffer).metadata();
      
      // Extract EXIF data
      const exifData = await this.extractExifData(buffer);
      
      // Generate pHash (simplified implementation)
      const pHash = await this.generatePHash(buffer);
      
      return {
        width: metadata.width || 0,
        height: metadata.height || 0,
        format: metadata.format || 'unknown',
        fileSize: buffer.length,
        pHash,
        exifData,
      };
    } catch (error) {
      console.error('Error analyzing image:', error);
      throw new Error('Failed to analyze image');
    }
  }

  async analyzeImageFromUrl(url: string): Promise<ImageMetadata> {
    try {
      // Create AbortController for timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'ImageOrigin/1.0 (Image Analysis Bot)',
          'Accept': 'image/*,*/*;q=0.9',
          'Referer': 'https://imageorigin.com',
        },
        redirect: 'follow',
        signal: controller.signal
      });
      
      clearTimeout(timeoutId);
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      // Check content type
      const contentType = response.headers.get('content-type');
      if (!contentType || !contentType.startsWith('image/')) {
        throw new Error(`Invalid content type: ${contentType || 'unknown'}. Expected image/*`);
      }
      
      const buffer = Buffer.from(await response.arrayBuffer());
      
      // Get image metadata with Sharp
      const metadata = await sharp(buffer).metadata();
      
      // Extract EXIF data
      const exifData = await this.extractExifData(buffer);
      
      // Generate pHash (simplified implementation)
      const pHash = await this.generatePHash(buffer);
      
      return {
        width: metadata.width || 0,
        height: metadata.height || 0,
        format: metadata.format || 'unknown',
        fileSize: buffer.length,
        pHash,
        exifData,
      };
    } catch (error) {
      console.error('Error analyzing image from URL:', error);
      throw new Error('Failed to analyze image from URL');
    }
  }

  private async extractExifData(buffer: Buffer): Promise<Record<string, any>> {
    try {
      const tags = ExifReader.load(buffer);
      
      const exifData: Record<string, any> = {};
      
      // Extract important EXIF fields
      if (tags.DateTimeOriginal) {
        exifData.DateTimeOriginal = tags.DateTimeOriginal.description;
      }
      if (tags.DateTime) {
        exifData.DateTime = tags.DateTime.description;
      }
      if (tags.Artist) {
        exifData.Artist = tags.Artist.description;
      }
      if (tags.Copyright) {
        exifData.Copyright = tags.Copyright.description;
      }
      if (tags.Make) {
        exifData.Make = tags.Make.description;
      }
      if (tags.Model) {
        exifData.Model = tags.Model.description;
      }
      if (tags.Software) {
        exifData.Software = tags.Software.description;
      }
      if (tags['Creator']) {
        exifData.Creator = tags['Creator'].description;
      }
      
      return exifData;
    } catch (error) {
      console.warn('Error extracting EXIF data:', error);
      return {};
    }
  }

  private async generatePHash(buffer: Buffer): Promise<string> {
    try {
      // Simplified pHash implementation using Sharp
      // Convert to grayscale, resize to 8x8, and create hash
      const resized = await sharp(buffer)
        .greyscale()
        .resize(8, 8, { fit: 'fill' })
        .raw()
        .toBuffer();
      
      // Calculate average pixel value
      let sum = 0;
      for (let i = 0; i < resized.length; i++) {
        sum += resized[i];
      }
      const average = sum / resized.length;
      
      // Create hash based on whether each pixel is above or below average
      let hash = '';
      for (let i = 0; i < resized.length; i++) {
        hash += resized[i] > average ? '1' : '0';
      }
      
      // Convert binary to hex
      let hexHash = '';
      for (let i = 0; i < hash.length; i += 4) {
        const binary = hash.substr(i, 4);
        hexHash += parseInt(binary, 2).toString(16);
      }
      
      return hexHash;
    } catch (error) {
      console.error('Error generating pHash:', error);
      return crypto.createHash('md5').update(buffer).digest('hex').substring(0, 16);
    }
  }
}

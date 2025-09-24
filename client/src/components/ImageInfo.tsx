import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Info } from 'lucide-react';
import { ImageMetadata } from '@/lib/types';

interface ImageInfoProps {
  image: File | string; // File object or URL
  metadata: ImageMetadata;
  previewUrl?: string;
}

export function ImageInfo({ image, metadata, previewUrl }: ImageInfoProps) {
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const formatDate = (dateString: string | undefined): string => {
    if (!dateString) return 'N/A';
    try {
      return new Date(dateString).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return dateString;
    }
  };

  return (
    <Card className="border border-border shadow-sm" data-testid="image-info-card">
      <CardContent className="p-6">
        <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center">
          <Info className="text-primary mr-2" size={20} />
          Thông tin hình ảnh
        </h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Image Preview */}
          <div className="space-y-3">
            {previewUrl ? (
              <img 
                src={previewUrl}
                alt="Uploaded image preview" 
                className="w-full h-48 object-cover rounded-lg border border-border"
                data-testid="image-preview"
              />
            ) : (
              <div className="w-full h-48 bg-muted rounded-lg border border-border flex items-center justify-center">
                <span className="text-muted-foreground">Không có preview</span>
              </div>
            )}
            <div className="text-sm text-muted-foreground text-center">
              Hình ảnh đã tải lên
            </div>
          </div>
          
          {/* Basic Info */}
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground">Kích thước</label>
              <p className="text-foreground" data-testid="image-dimensions">
                {metadata.width} × {metadata.height} px
              </p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground">Kích thước tệp</label>
              <p className="text-foreground" data-testid="image-filesize">
                {formatFileSize(metadata.fileSize)}
              </p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground">Định dạng</label>
              <p className="text-foreground" data-testid="image-format">
                {metadata.format.toUpperCase()}
              </p>
            </div>
          </div>
          
          {/* Technical Info */}
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground">pHash</label>
              <p className="text-foreground font-mono text-sm" data-testid="image-phash">
                {metadata.pHash}
              </p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground">EXIF Ngày chụp</label>
              <p className="text-foreground" data-testid="exif-datetime">
                {formatDate(metadata.exifData.DateTimeOriginal || metadata.exifData.DateTime)}
              </p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground">Tác giả (EXIF)</label>
              <p className="text-foreground" data-testid="exif-artist">
                {metadata.exifData.Artist || metadata.exifData.Creator || 'N/A'}
              </p>
            </div>
          </div>
          
          {/* Additional EXIF */}
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground">Bản quyền (EXIF)</label>
              <p className="text-foreground" data-testid="exif-copyright">
                {metadata.exifData.Copyright || 'N/A'}
              </p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground">Thiết bị</label>
              <p className="text-foreground" data-testid="exif-camera">
                {metadata.exifData.Make && metadata.exifData.Model ? 
                  `${metadata.exifData.Make} ${metadata.exifData.Model}` : 'N/A'}
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

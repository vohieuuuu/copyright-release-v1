import React, { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Upload, Link, Image as ImageIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ImageUploadProps {
  onImageUpload: (file: File) => void;
  onUrlSubmit: (url: string) => void;
  isLoading: boolean;
}

export function ImageUpload({ onImageUpload, onUrlSubmit, isLoading }: ImageUploadProps) {
  const [url, setUrl] = useState('');

  const onDrop = useCallback((acceptedFiles: File[]) => {
    if (acceptedFiles.length > 0) {
      onImageUpload(acceptedFiles[0]);
    }
  }, [onImageUpload]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp']
    },
    maxFiles: 1,
    maxSize: 10 * 1024 * 1024, // 10MB
    disabled: isLoading
  });

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (url.trim()) {
      onUrlSubmit(url.trim());
    }
  };

  return (
    <Card className="border border-border shadow-sm" data-testid="upload-card">
      <CardContent className="p-6">
        <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center">
          <Upload className="text-primary mr-2" size={20} />
          Tải lên hình ảnh
        </h3>
        
        {/* Upload Area */}
        <div 
          {...getRootProps()} 
          className={cn(
            "border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors",
            isDragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary",
            isLoading && "opacity-50 cursor-not-allowed"
          )}
          data-testid="upload-area"
        >
          <input {...getInputProps()} />
          <div className="space-y-4">
            <div className="text-6xl text-muted-foreground">
              <Upload className="mx-auto" size={64} />
            </div>
            <div>
              <p className="text-lg font-medium text-foreground">
                {isDragActive ? 'Thả hình ảnh tại đây...' : 'Kéo thả hình ảnh vào đây'}
              </p>
              <p className="text-muted-foreground">
                hoặc <span className="text-primary font-medium">chọn tệp</span> từ máy tính
              </p>
            </div>
            <div className="text-sm text-muted-foreground">
              Hỗ trợ JPG, PNG, WebP • Tối đa 10MB
            </div>
          </div>
        </div>

        {/* URL Input */}
        <div className="mt-6">
          <div className="flex items-center text-muted-foreground mb-3">
            <div className="flex-1 h-px bg-border"></div>
            <span className="px-4 text-sm">hoặc</span>
            <div className="flex-1 h-px bg-border"></div>
          </div>
          
          <form onSubmit={handleUrlSubmit} className="flex space-x-3">
            <Input
              type="url"
              placeholder="Dán URL hình ảnh..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="flex-1"
              disabled={isLoading}
              data-testid="input-url"
            />
            <Button 
              type="submit" 
              disabled={!url.trim() || isLoading}
              data-testid="button-check-url"
            >
              <ImageIcon className="mr-2" size={16} />
              Kiểm tra
            </Button>
          </form>
        </div>
      </CardContent>
    </Card>
  );
}

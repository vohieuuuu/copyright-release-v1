import React, { useState, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ImageUpload } from '@/components/ImageUpload';
import { AnalysisProgress } from '@/components/AnalysisProgress';
import { ImageInfo } from '@/components/ImageInfo';
import { BestOriginal } from '@/components/BestOriginal';
import { CandidatesTable } from '@/components/CandidatesTable';
import { Timeline } from '@/components/Timeline';
import { LegalWarnings } from '@/components/LegalWarnings';
import { ExportReport } from '@/components/ExportReport';
import { imageApi } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import type { AnalysisResult, UploadResult, ImageMetadata } from '@/lib/types';
import { Search, Globe, Clock, Shield, Download, ExternalLink } from 'lucide-react';

interface AnalysisStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
}

export default function Home() {
  const { toast } = useToast();
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [analysisSteps, setAnalysisSteps] = useState<AnalysisStep[]>([
    { id: 'exif', label: 'Trích xuất EXIF metadata', status: 'pending' },
    { id: 'phash', label: 'Tạo pHash fingerprint', status: 'pending' },
    { id: 'vision', label: 'Google Vision Web Detection', status: 'pending' },
    { id: 'wayback', label: 'Wayback Machine CDX API', status: 'pending' },
    { id: 'metadata', label: 'Thu thập metadata', status: 'pending' },
  ]);
  const [processingTime, setProcessingTime] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  // Upload mutation
  const uploadMutation = useMutation({
    mutationFn: imageApi.uploadImage,
    onSuccess: (data: UploadResult) => {
      setUploadResult(data);
      toast({
        title: "Tải lên thành công",
        description: "Hình ảnh đã được phân tích metadata cơ bản",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Lỗi tải lên",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Analysis mutation
  const analysisMutation = useMutation({
    mutationFn: imageApi.checkImage,
    onSuccess: (data: AnalysisResult) => {
      setAnalysisResult(data);
      setIsAnalyzing(false);
      setAnalysisSteps(steps => steps.map(step => ({ ...step, status: 'completed' as const })));
      
      if (data.bestOriginal) {
        toast({
          title: "Phân tích hoàn tất",
          description: `Tìm thấy ${data.candidates.length} ứng viên với độ tin cậy ${Math.round(data.bestOriginal.confidence * 100)}%`,
        });
      } else {
        toast({
          title: "Phân tích hoàn tất",
          description: `Tìm thấy ${data.candidates.length} ứng viên nhưng không xác định được nguồn gốc tin cậy`,
          variant: "destructive",
        });
      }
    },
    onError: (error: Error) => {
      setIsAnalyzing(false);
      setAnalysisSteps(steps => steps.map(step => ({ ...step, status: 'failed' as const })));
      toast({
        title: "Lỗi phân tích",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Export mutation
  const exportMutation = useMutation({
    mutationFn: ({ queryId, format }: { queryId: string; format: 'json' | 'csv' }) => 
      imageApi.exportQuery(queryId, format),
    onSuccess: (data, variables) => {
      // Create download link
      const blob = new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], {
        type: variables.format === 'json' ? 'application/json' : 'text/csv'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `image-origin-${variables.queryId}.${variables.format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast({
        title: "Xuất báo cáo thành công",
        description: `Đã tải xuống file ${variables.format.toUpperCase()}`,
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Lỗi xuất báo cáo",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Handle image upload
  const handleImageUpload = async (file: File) => {
    // Create preview URL
    const previewUrl = URL.createObjectURL(file);
    setImagePreviewUrl(previewUrl);
    
    // Upload file
    uploadMutation.mutate(file);
  };

  // Handle URL submit
  const handleUrlSubmit = (url: string) => {
    setImagePreviewUrl(url);
    
    // Start analysis directly with URL
    startAnalysis({ imageUrl: url });
  };

  // Start analysis process
  const startAnalysis = (request: { imageUrl?: string; uploadId?: string }) => {
    setIsAnalyzing(true);
    setAnalysisResult(null);
    setProcessingTime(0);
    
    // Reset steps
    setAnalysisSteps(steps => steps.map(step => ({ ...step, status: 'pending' as const })));
    
    // Start progress simulation
    simulateProgress();
    
    // Start actual analysis
    analysisMutation.mutate({
      ...request,
      providers: ["vision", "wayback", "rss", "http"],
      maxCandidates: 25,
      timeoutSec: 20,
      needSnapshot: true,
    });
  };

  // Simulate progress for better UX
  const simulateProgress = () => {
    let currentStep = 0;
    const progressInterval = setInterval(() => {
      if (currentStep < analysisSteps.length && isAnalyzing) {
        setAnalysisSteps(steps => steps.map((step, index) => {
          if (index < currentStep) return { ...step, status: 'completed' as const };
          if (index === currentStep) return { ...step, status: 'running' as const };
          return step;
        }));
        currentStep++;
      } else {
        clearInterval(progressInterval);
      }
    }, 2000);
  };

  // Update processing time
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isAnalyzing) {
      interval = setInterval(() => {
        setProcessingTime(time => time + 1000);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isAnalyzing]);

  // Start analysis after successful upload
  useEffect(() => {
    if (uploadResult && !isAnalyzing && !analysisResult) {
      startAnalysis({ uploadId: uploadResult.uploadId });
    }
  }, [uploadResult]);

  // Handle export
  const handleExport = (format: 'json' | 'csv' | 'pdf' | 'archive') => {
    if (!analysisResult) return;
    
    if (format === 'pdf' || format === 'archive') {
      toast({
        title: "Tính năng đang phát triển",
        description: `Xuất ${format.toUpperCase()} sẽ được hỗ trợ trong phiên bản tới`,
      });
      return;
    }
    
    exportMutation.mutate({
      queryId: analysisResult.queryId,
      format: format as 'json' | 'csv'
    });
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="bg-card border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-4">
              <div className="bg-primary text-primary-foreground w-10 h-10 rounded-lg flex items-center justify-center">
                <Search className="text-lg" size={20} />
              </div>
              <div>
                <h1 className="text-xl font-bold text-foreground">ImageOrigin</h1>
                <p className="text-sm text-muted-foreground">Kiểm tra nguồn gốc hình ảnh</p>
              </div>
            </div>
            <nav className="hidden md:flex items-center space-x-6">
              <a href="#" className="text-muted-foreground hover:text-foreground transition-colors">Trang chủ</a>
              <a href="#" className="text-muted-foreground hover:text-foreground transition-colors">Hướng dẫn</a>
              <a href="#" className="text-muted-foreground hover:text-foreground transition-colors">API</a>
              <button className="bg-primary text-primary-foreground px-4 py-2 rounded-md text-sm font-medium hover:bg-primary/90 transition-colors">
                Đăng nhập
              </button>
            </nav>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Hero Section */}
        <div className="text-center mb-12">
          <h2 className="text-4xl font-bold text-foreground mb-4">
            Xác minh nguồn gốc hình ảnh một cách chính xác
          </h2>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto">
            Tìm kiếm ngược hình ảnh với AI, phân tích metadata, và xác định nguồn gốc tin cậy nhất 
            để bảo vệ bản quyền và tránh rủi ro pháp lý.
          </p>
        </div>

        {/* Upload Section */}
        <ImageUpload
          onImageUpload={handleImageUpload}
          onUrlSubmit={handleUrlSubmit}
          isLoading={uploadMutation.isPending || isAnalyzing}
        />

        {/* Results Section */}
        {(isAnalyzing || uploadResult || analysisResult) && (
          <div className="mt-8 space-y-6">
            
            {/* Analysis Progress */}
            {isAnalyzing && (
              <AnalysisProgress
                steps={analysisSteps}
                processingTime={processingTime}
                estimatedTime={15000}
              />
            )}

            {/* Image Analysis Info */}
            {uploadResult && (
              <ImageInfo
                image={uploadResult.uploadId}
                metadata={uploadResult.metadata}
                previewUrl={imagePreviewUrl || undefined}
              />
            )}

            {/* Best Original Result */}
            {analysisResult?.bestOriginal && (
              <BestOriginal bestOriginal={analysisResult.bestOriginal} />
            )}

            {/* All Candidates */}
            {analysisResult && analysisResult.candidates.length > 0 && (
              <CandidatesTable
                candidates={analysisResult.candidates}
                onExport={(format) => handleExport(format)}
                isExporting={exportMutation.isPending}
              />
            )}

            {/* Timeline */}
            {analysisResult && (uploadResult?.metadata.exifData || analysisResult.bestOriginal) && (
              <Timeline
                exifData={uploadResult?.metadata.exifData || {}}
                bestOriginal={analysisResult.bestOriginal}
                candidates={analysisResult.candidates}
              />
            )}

            {/* Legal Warnings & Recommendations */}
            {analysisResult && (
              <LegalWarnings bestOriginal={analysisResult.bestOriginal} />
            )}

            {/* Export & Actions */}
            {analysisResult && (
              <ExportReport
                queryId={analysisResult.queryId}
                onExport={handleExport}
                isExporting={exportMutation.isPending}
              />
            )}
            
            {/* Warnings */}
            {analysisResult && analysisResult.warnings.length > 0 && (
              <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                <h4 className="font-medium text-yellow-800 mb-2">Cảnh báo:</h4>
                <ul className="list-disc list-inside text-yellow-700 space-y-1">
                  {analysisResult.warnings.map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

          </div>
        )}

      </main>

      {/* Footer */}
      <footer className="bg-card border-t border-border mt-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="col-span-1 md:col-span-2">
              <div className="flex items-center space-x-4 mb-4">
                <div className="bg-primary text-primary-foreground w-10 h-10 rounded-lg flex items-center justify-center">
                  <Search size={20} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-foreground">ImageOrigin</h3>
                  <p className="text-sm text-muted-foreground">Kiểm tra nguồn gốc hình ảnh</p>
                </div>
              </div>
              <p className="text-muted-foreground mb-4">
                Công cụ AI tiên tiến giúp xác minh nguồn gốc hình ảnh, bảo vệ bản quyền 
                và giảm thiểu rủi ro pháp lý cho doanh nghiệp và cá nhân.
              </p>
              <div className="flex space-x-4">
                <a href="#" className="text-muted-foreground hover:text-primary">
                  <ExternalLink size={20} />
                </a>
                <a href="#" className="text-muted-foreground hover:text-primary">
                  <Globe size={20} />
                </a>
                <a href="#" className="text-muted-foreground hover:text-primary">
                  <Clock size={20} />
                </a>
              </div>
            </div>
            
            <div>
              <h4 className="font-semibold text-foreground mb-4">Sản phẩm</h4>
              <ul className="space-y-2 text-muted-foreground">
                <li><a href="#" className="hover:text-foreground transition-colors">Kiểm tra ảnh</a></li>
                <li><a href="#" className="hover:text-foreground transition-colors">API</a></li>
                <li><a href="#" className="hover:text-foreground transition-colors">Batch Processing</a></li>
                <li><a href="#" className="hover:text-foreground transition-colors">Enterprise</a></li>
              </ul>
            </div>
            
            <div>
              <h4 className="font-semibold text-foreground mb-4">Hỗ trợ</h4>
              <ul className="space-y-2 text-muted-foreground">
                <li><a href="#" className="hover:text-foreground transition-colors">Hướng dẫn</a></li>
                <li><a href="#" className="hover:text-foreground transition-colors">FAQ</a></li>
                <li><a href="#" className="hover:text-foreground transition-colors">Liên hệ</a></li>
                <li><a href="#" className="hover:text-foreground transition-colors">Điều khoản</a></li>
              </ul>
            </div>
          </div>
          
          <div className="border-t border-border pt-8 mt-8">
            <div className="flex flex-col md:flex-row justify-between items-center">
              <p className="text-muted-foreground text-sm">
                © 2024 ImageOrigin. Tất cả quyền được bảo lưu.
              </p>
              <p className="text-muted-foreground text-sm mt-2 md:mt-0">
                Múi giờ: Asia/Bangkok (UTC+7)
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

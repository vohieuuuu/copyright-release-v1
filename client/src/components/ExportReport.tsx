import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Download, FileText, Table, Archive, Info } from 'lucide-react';

interface ExportReportProps {
  queryId: string;
  onExport: (format: 'json' | 'csv' | 'pdf' | 'archive') => void;
  isExporting: boolean;
}

export function ExportReport({ queryId, onExport, isExporting }: ExportReportProps) {
  return (
    <Card className="border border-border shadow-sm" data-testid="export-report-card">
      <CardContent className="p-6">
        <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center">
          <Download className="mr-2" size={20} />
          Xuất báo cáo
        </h3>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <Button 
            onClick={() => onExport('json')}
            disabled={isExporting}
            className="flex items-center justify-center space-x-2 py-3 px-4"
            data-testid="button-export-json"
          >
            <FileText size={16} />
            <span>JSON đầy đủ</span>
          </Button>
          
          <Button 
            variant="secondary"
            onClick={() => onExport('pdf')}
            disabled={isExporting}
            className="flex items-center justify-center space-x-2 py-3 px-4"
            data-testid="button-export-pdf"
          >
            <FileText size={16} />
            <span>PDF Report</span>
          </Button>
          
          <Button 
            variant="outline"
            onClick={() => onExport('csv')}
            disabled={isExporting}
            className="flex items-center justify-center space-x-2 py-3 px-4 border-accent text-accent hover:bg-accent hover:text-accent-foreground"
            data-testid="button-export-csv"
          >
            <Table size={16} />
            <span>CSV Summary</span>
          </Button>
          
          <Button 
            variant="outline"
            onClick={() => onExport('archive')}
            disabled={isExporting}
            className="flex items-center justify-center space-x-2 py-3 px-4"
            data-testid="button-export-archive"
          >
            <Archive size={16} />
            <span>Evidence Archive</span>
          </Button>
        </div>
        
        <div className="mt-4 p-4 bg-muted rounded-lg">
          <div className="flex items-start text-sm text-muted-foreground">
            <Info className="mr-2 mt-0.5 flex-shrink-0" size={16} />
            <span>
              Báo cáo bao gồm timestamp, hash SHA-256, và liên kết đến các snapshot Wayback Machine 
              để đảm bảo tính minh bạch và có thể kiểm chứng. Tất cả thời gian hiển thị theo múi giờ Asia/Bangkok (UTC+7).
            </span>
          </div>
        </div>
        
        {isExporting && (
          <div className="mt-4 flex items-center justify-center text-sm text-muted-foreground">
            <Download className="animate-pulse mr-2" size={16} />
            Đang chuẩn bị báo cáo...
          </div>
        )}
      </CardContent>
    </Card>
  );
}

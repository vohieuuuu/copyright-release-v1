import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Crown, ExternalLink, CheckCircle } from 'lucide-react';
import { BestOriginal as BestOriginalType } from '@/lib/types';

interface BestOriginalProps {
  bestOriginal: BestOriginalType;
}

const domainTypeLabels: Record<string, { label: string; color: string }> = {
  stock: { label: 'Stock Photo', color: 'bg-red-100 text-red-800' },
  author: { label: 'Author Portfolio', color: 'bg-blue-100 text-blue-800' },
  portfolio: { label: 'Portfolio Platform', color: 'bg-purple-100 text-purple-800' },
  news: { label: 'News Outlet', color: 'bg-green-100 text-green-800' },
  social: { label: 'Social Media', color: 'bg-yellow-100 text-yellow-800' },
  aggregator: { label: 'Aggregator', color: 'bg-gray-100 text-gray-800' },
  unknown: { label: 'Unknown', color: 'bg-gray-100 text-gray-800' },
};

const evidenceLabels: Record<string, string> = {
  meta: 'Meta published_time',
  rss: 'RSS pubDate',
  wayback: 'Wayback snapshot',
  http_header: 'HTTP Last-Modified',
  copyright: 'Copyright info',
  exif: 'Nhất quán với EXIF'
};

export function BestOriginal({ bestOriginal }: BestOriginalProps) {
  const domainTypeInfo = domainTypeLabels[bestOriginal.domainType] || domainTypeLabels.unknown;

  const handleViewOriginal = () => {
    window.open(bestOriginal.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <Card className="border-2 border-secondary shadow-sm" data-testid="best-original-card">
      <div className="bg-secondary text-secondary-foreground px-6 py-4 rounded-t-lg">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold flex items-center">
            <Crown className="mr-2" size={20} />
            Nguồn gốc khả năng cao nhất
          </h3>
          <div className="flex items-center space-x-2">
            <span className="text-sm">Độ tin cậy:</span>
            <span className="bg-white/20 px-2 py-1 rounded text-sm font-bold" data-testid="confidence-score">
              {Math.round(bestOriginal.confidence * 100)}%
            </span>
          </div>
        </div>
      </div>
      
      <CardContent className="p-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground">URL nguồn</label>
              <p className="text-foreground break-all" data-testid="best-original-url">
                {bestOriginal.url}
              </p>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-sm font-medium text-muted-foreground">Loại domain</label>
                <div className="flex items-center mt-1">
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${domainTypeInfo.color}`}>
                    {domainTypeInfo.label}
                  </span>
                </div>
              </div>
              <div>
                <label className="text-sm font-medium text-muted-foreground">Ngày đăng sớm nhất</label>
                <p className="text-foreground" data-testid="publish-date">
                  {bestOriginal.firstSeenDateLocal || 'N/A'}
                </p>
              </div>
            </div>
            
            <div>
              <label className="text-sm font-medium text-muted-foreground">Lý do lựa chọn</label>
              <p className="text-foreground" data-testid="rationale">
                {bestOriginal.rationale}
              </p>
            </div>
          </div>
          
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground">Bằng chứng</label>
              <div className="space-y-2 mt-2" data-testid="evidence-list">
                {bestOriginal.evidence.map((evidenceType, index) => (
                  <div key={index} className="flex items-center text-sm">
                    <CheckCircle className="text-secondary mr-2" size={16} />
                    <span>{evidenceLabels[evidenceType] || evidenceType}</span>
                  </div>
                ))}
              </div>
            </div>
            
            <Button 
              onClick={handleViewOriginal}
              className="w-full"
              data-testid="button-view-original"
            >
              <ExternalLink className="mr-2" size={16} />
              Xem trang gốc
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { List, Download, ExternalLink } from 'lucide-react';
import { Candidate } from '@/lib/types';

interface CandidatesTableProps {
  candidates: Candidate[];
  onExport: (format: 'json' | 'csv') => void;
  isExporting: boolean;
}

type SortOption = 'score' | 'date' | 'domain';

const domainTypeLabels: Record<string, { label: string; color: string }> = {
  stock: { label: 'Stock', color: 'bg-red-100 text-red-800' },
  author: { label: 'Author', color: 'bg-blue-100 text-blue-800' },
  portfolio: { label: 'Portfolio', color: 'bg-purple-100 text-purple-800' },
  news: { label: 'News', color: 'bg-green-100 text-green-800' },
  social: { label: 'Social', color: 'bg-yellow-100 text-yellow-800' },
  aggregator: { label: 'Aggregator', color: 'bg-gray-100 text-gray-800' },
  unknown: { label: 'Unknown', color: 'bg-gray-100 text-gray-800' },
};

const evidenceLabels: Record<string, string> = {
  meta: 'M',
  rss: 'R', 
  wayback: 'W',
  http_header: 'L',
  copyright: 'C',
  exif: 'E'
};

export function CandidatesTable({ candidates, onExport, isExporting }: CandidatesTableProps) {
  const [sortBy, setSortBy] = useState<SortOption>('score');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const sortedCandidates = [...candidates].sort((a, b) => {
    switch (sortBy) {
      case 'score':
        return b.score - a.score;
      case 'date':
        const aDate = Object.values(a.dates)[0];
        const bDate = Object.values(b.dates)[0];
        if (!aDate || !bDate) return 0;
        return new Date(aDate).getTime() - new Date(bDate).getTime();
      case 'domain':
        return a.domainType.localeCompare(b.domainType);
      default:
        return 0;
    }
  });

  const totalPages = Math.ceil(sortedCandidates.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentCandidates = sortedCandidates.slice(startIndex, endIndex);

  const formatDate = (dates: Record<string, string>): string => {
    const dateValue = Object.values(dates)[0];
    if (!dateValue) return 'N/A';
    
    try {
      return new Date(dateValue).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return dateValue;
    }
  };

  const truncateUrl = (url: string, maxLength = 40): string => {
    if (url.length <= maxLength) return url;
    return url.substring(0, maxLength) + '...';
  };

  const openUrl = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <Card className="border border-border shadow-sm" data-testid="candidates-table-card">
      <div className="px-6 py-4 border-b border-border">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground flex items-center">
            <List className="mr-2" size={20} />
            Tất cả ứng viên ({candidates.length} kết quả)
          </h3>
          <div className="flex items-center space-x-3">
            <Select value={sortBy} onValueChange={(value: SortOption) => setSortBy(value)}>
              <SelectTrigger className="w-48" data-testid="sort-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="score">Sắp xếp theo điểm</SelectItem>
                <SelectItem value="date">Sắp xếp theo ngày</SelectItem>
                <SelectItem value="domain">Sắp xếp theo domain</SelectItem>
              </SelectContent>
            </Select>
            <Button 
              variant="outline"
              onClick={() => onExport('json')}
              disabled={isExporting}
              data-testid="button-export-json"
            >
              <Download className="mr-2" size={16} />
              Xuất JSON
            </Button>
          </div>
        </div>
      </div>
      
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted">
              <TableHead className="font-medium text-muted-foreground">URL</TableHead>
              <TableHead className="font-medium text-muted-foreground">Domain</TableHead>
              <TableHead className="font-medium text-muted-foreground">Ngày đăng</TableHead>
              <TableHead className="font-medium text-muted-foreground">Kích thước</TableHead>
              <TableHead className="font-medium text-muted-foreground">Điểm</TableHead>
              <TableHead className="font-medium text-muted-foreground">Bằng chứng</TableHead>
              <TableHead className="font-medium text-muted-foreground">Hành động</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {currentCandidates.map((candidate, index) => {
              const domainTypeInfo = domainTypeLabels[candidate.domainType] || domainTypeLabels.unknown;
              
              return (
                <TableRow 
                  key={`${candidate.url}-${index}`} 
                  className="border-t border-border hover:bg-muted/50"
                  data-testid={`candidate-row-${index}`}
                >
                  <TableCell>
                    <div className="max-w-md">
                      <span 
                        className="text-foreground cursor-pointer hover:text-primary"
                        onClick={() => openUrl(candidate.url)}
                        title={candidate.url}
                        data-testid={`candidate-url-${index}`}
                      >
                        {truncateUrl(candidate.url)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className={`px-2 py-1 rounded-full text-xs font-medium ${domainTypeInfo.color}`}>
                      {domainTypeInfo.label}
                    </span>
                  </TableCell>
                  <TableCell className="text-foreground">
                    {formatDate(candidate.dates)}
                  </TableCell>
                  <TableCell className="text-foreground">
                    {candidate.imageSize ? 
                      `${candidate.imageSize[0]}×${candidate.imageSize[1]}` : 'N/A'}
                  </TableCell>
                  <TableCell>
                    <span 
                      className={`font-bold ${candidate.score >= 0.8 ? 'text-secondary' : 'text-foreground'}`}
                      data-testid={`candidate-score-${index}`}
                    >
                      {candidate.score.toFixed(2)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex space-x-1" data-testid={`candidate-evidence-${index}`}>
                      {candidate.evidence.length > 0 ? (
                        candidate.evidence.map((evidence, evidenceIndex) => (
                          <span 
                            key={evidenceIndex}
                            className="bg-secondary/20 text-secondary px-1 py-0.5 rounded text-xs font-medium"
                            title={evidence}
                          >
                            {evidenceLabels[evidence] || evidence.charAt(0).toUpperCase()}
                          </span>
                        ))
                      ) : (
                        <span className="bg-muted text-muted-foreground px-1 py-0.5 rounded text-xs">
                          -
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openUrl(candidate.url)}
                      data-testid={`button-view-candidate-${index}`}
                    >
                      <ExternalLink size={14} />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      
      {/* Pagination */}
      {totalPages > 1 && (
        <div className="px-6 py-4 border-t border-border">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Hiển thị {startIndex + 1} đến {Math.min(endIndex, candidates.length)} trong {candidates.length} kết quả
            </p>
            <div className="flex items-center space-x-2" data-testid="pagination">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                disabled={currentPage === 1}
                data-testid="button-prev-page"
              >
                Trước
              </Button>
              
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const pageNum = Math.max(1, Math.min(totalPages - 4, currentPage - 2)) + i;
                return (
                  <Button
                    key={pageNum}
                    variant={currentPage === pageNum ? "default" : "outline"}
                    size="sm"
                    onClick={() => setCurrentPage(pageNum)}
                    data-testid={`button-page-${pageNum}`}
                  >
                    {pageNum}
                  </Button>
                );
              })}
              
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                disabled={currentPage === totalPages}
                data-testid="button-next-page"
              >
                Sau
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

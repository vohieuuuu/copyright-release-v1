import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Clock, Camera, Globe, Archive, Share } from 'lucide-react';
import { Candidate, BestOriginal } from '@/lib/types';

interface TimelineProps {
  exifData: Record<string, any>;
  bestOriginal: BestOriginal | null;
  candidates: Candidate[];
}

interface TimelineEvent {
  id: string;
  title: string;
  date: string;
  description: string;
  type: 'exif' | 'original' | 'wayback' | 'social';
  icon: React.ReactNode;
  color: string;
}

export function Timeline({ exifData, bestOriginal, candidates }: TimelineProps) {
  const events: TimelineEvent[] = [];

  // Add EXIF date if available
  if (exifData.DateTimeOriginal || exifData.DateTime) {
    const exifDate = exifData.DateTimeOriginal || exifData.DateTime;
    events.push({
      id: 'exif',
      title: 'EXIF Ngày chụp gốc',
      date: exifDate,
      description: 'Ngày chụp được ghi trong metadata EXIF của ảnh',
      type: 'exif',
      icon: <Camera className="text-secondary-foreground" size={16} />,
      color: 'bg-secondary'
    });
  }

  // Add best original if available
  if (bestOriginal && bestOriginal.firstSeenDateUtc) {
    const bestOriginalCandidate = candidates.find(c => c.url === bestOriginal.url);
    events.push({
      id: 'original',
      title: 'Đăng tải đầu tiên',
      date: bestOriginal.firstSeenDateUtc,
      description: `${new URL(bestOriginal.url).hostname} - Trang ${
        bestOriginal.domainType === 'author' ? 'portfolio tác giả' :
        bestOriginal.domainType === 'stock' ? 'stock photo' :
        bestOriginal.domainType === 'news' ? 'tin tức' :
        bestOriginal.domainType
      }`,
      type: 'original',
      icon: <Globe className="text-primary-foreground" size={16} />,
      color: 'bg-primary'
    });
  }

  // Add wayback snapshots
  const waybackCandidates = candidates.filter(c => 
    c.dates.wayback_first_seen && c.url !== bestOriginal?.url
  );
  
  if (waybackCandidates.length > 0) {
    const earliestWayback = waybackCandidates.reduce((earliest, candidate) => {
      const candidateTime = new Date(candidate.dates.wayback_first_seen!).getTime();
      const earliestTime = new Date(earliest.dates.wayback_first_seen!).getTime();
      return candidateTime < earliestTime ? candidate : earliest;
    });

    events.push({
      id: 'wayback',
      title: 'Wayback Machine',
      date: earliestWayback.dates.wayback_first_seen!,
      description: 'Snapshot đầu tiên của trang web trong Wayback Machine',
      type: 'wayback',
      icon: <Archive className="text-accent-foreground" size={16} />,
      color: 'bg-accent'
    });
  }

  // Add social media appearances
  const socialCandidates = candidates.filter(c => 
    c.domainType === 'social' && Object.keys(c.dates).length > 0
  );
  
  if (socialCandidates.length > 0) {
    const earliestSocial = socialCandidates.reduce((earliest, candidate) => {
      const candidateDate = Object.values(candidate.dates)[0];
      const earliestDate = Object.values(earliest.dates)[0];
      if (!candidateDate || !earliestDate) return earliest;
      
      const candidateTime = new Date(candidateDate).getTime();
      const earliestTime = new Date(earliestDate).getTime();
      return candidateTime < earliestTime ? candidate : earliest;
    });

    const socialDate = Object.values(earliestSocial.dates)[0];
    if (socialDate) {
      events.push({
        id: 'social',
        title: 'Xuất hiện trên mạng xã hội',
        date: socialDate,
        description: `${new URL(earliestSocial.url).hostname} - Có thể là chia sẻ lại từ nguồn gốc`,
        type: 'social',
        icon: <Share className="text-muted-foreground" size={16} />,
        color: 'bg-muted'
      });
    }
  }

  // Sort events by date
  events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const formatDate = (dateString: string): string => {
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

  if (events.length === 0) {
    return (
      <Card className="border border-border shadow-sm">
        <CardContent className="p-6 text-center">
          <div className="text-muted-foreground">
            <Clock className="mx-auto mb-2" size={48} />
            <p>Không có đủ thông tin để hiển thị timeline</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border border-border shadow-sm" data-testid="timeline-card">
      <div className="px-6 py-4 border-b border-border">
        <h3 className="text-lg font-semibold text-foreground flex items-center">
          <Clock className="mr-2" size={20} />
          Timeline xuất hiện
        </h3>
      </div>
      
      <CardContent className="p-6">
        <div className="relative">
          {/* Timeline line */}
          <div className="absolute left-4 top-0 bottom-0 w-0.5 bg-border"></div>
          
          <div className="space-y-6">
            {events.map((event, index) => (
              <div key={event.id} className="relative flex items-start" data-testid={`timeline-event-${index}`}>
                <div className={`flex-shrink-0 w-8 h-8 ${event.color} rounded-full flex items-center justify-center z-10`}>
                  {event.icon}
                </div>
                <div className="ml-4 flex-1">
                  <div className="bg-muted rounded-lg p-4">
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="font-medium text-foreground" data-testid={`timeline-title-${index}`}>
                        {event.title}
                      </h4>
                      <span className="text-sm text-muted-foreground" data-testid={`timeline-date-${index}`}>
                        {formatDate(event.date)}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground" data-testid={`timeline-description-${index}`}>
                      {event.description}
                    </p>
                    
                    {/* Show evidence badges for original posts */}
                    {event.type === 'original' && bestOriginal && (
                      <div className="flex space-x-2 mt-2">
                        {bestOriginal.evidence.map((evidence, evidenceIndex) => (
                          <span 
                            key={evidenceIndex}
                            className="bg-secondary/20 text-secondary px-2 py-1 rounded text-xs font-medium"
                          >
                            {evidence === 'meta' ? 'Meta' : 
                             evidence === 'rss' ? 'RSS' :
                             evidence === 'wayback' ? 'Wayback' :
                             evidence}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

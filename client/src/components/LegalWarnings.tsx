import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { AlertTriangle, Shield, Info } from 'lucide-react';
import { BestOriginal } from '@/lib/types';

interface LegalWarningsProps {
  bestOriginal: BestOriginal | null;
}

export function LegalWarnings({ bestOriginal }: LegalWarningsProps) {
  if (!bestOriginal) {
    return (
      <Card className="border-l-4 border-l-accent shadow-sm" data-testid="legal-warnings-no-result">
        <CardContent className="p-6">
          <div className="flex items-start space-x-3">
            <div className="flex-shrink-0">
              <AlertTriangle className="text-accent" size={24} />
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-semibold text-foreground mb-3">
                Không xác định được nguồn gốc
              </h3>
              
              <div className="bg-accent/10 border border-accent/20 rounded-lg p-4">
                <h4 className="font-medium text-foreground mb-2">
                  <Shield className="text-accent mr-2 inline" size={16} />
                  Khuyến nghị an toàn
                </h4>
                <p className="text-sm text-muted-foreground mb-3">
                  Không thể xác định nguồn gốc tin cậy của hình ảnh. Việc sử dụng có thể tiềm ẩn rủi ro về bản quyền.
                </p>
                <div className="text-sm">
                  <strong className="text-foreground">Các bước tiếp theo:</strong>
                  <ul className="list-disc list-inside text-muted-foreground mt-1 space-y-1">
                    <li>Xem xét sử dụng hình ảnh có license rõ ràng từ các trang stock photo</li>
                    <li>Tìm hình ảnh thay thế có nguồn gốc minh bạch</li>
                    <li>Tham khảo ý kiến chuyên gia pháp lý nếu cần thiết</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const getRiskLevel = (): 'high' | 'medium' | 'low' => {
    if (bestOriginal.domainType === 'stock') return 'low';
    if (bestOriginal.domainType === 'author') return 'high';
    if (bestOriginal.domainType === 'news') return 'medium';
    if (bestOriginal.domainType === 'portfolio') return 'high';
    return 'high';
  };

  const riskLevel = getRiskLevel();
  const hostname = new URL(bestOriginal.url).hostname;

  return (
    <Card className="border-l-4 border-l-accent shadow-sm" data-testid="legal-warnings-card">
      <CardContent className="p-6">
        <div className="flex items-start space-x-3">
          <div className="flex-shrink-0">
            <AlertTriangle className="text-accent" size={24} />
          </div>
          <div className="flex-1">
            <h3 className="text-lg font-semibold text-foreground mb-3">
              Cảnh báo rủi ro và khuyến nghị
            </h3>
            
            <div className="space-y-4">
              {/* Risk Assessment */}
              <div className={`border rounded-lg p-4 ${
                riskLevel === 'high' ? 'bg-red-50 border-red-200' :
                riskLevel === 'medium' ? 'bg-yellow-50 border-yellow-200' :
                'bg-green-50 border-green-200'
              }`}>
                <h4 className="font-medium text-foreground mb-2 flex items-center">
                  <Shield className={`mr-2 ${
                    riskLevel === 'high' ? 'text-red-600' :
                    riskLevel === 'medium' ? 'text-yellow-600' :
                    'text-green-600'
                  }`} size={16} />
                  {riskLevel === 'high' ? 'Rủi ro cao' :
                   riskLevel === 'medium' ? 'Rủi ro trung bình' :
                   'Rủi ro thấp'} - Bản quyền
                </h4>
                
                <p className="text-sm text-muted-foreground mb-3" data-testid="risk-description">
                  {bestOriginal.domainType === 'stock' ? 
                    'Hình ảnh từ trang stock photo. Cần kiểm tra license cụ thể.' :
                  bestOriginal.domainType === 'author' ?
                    'Hình ảnh được xác định có nguồn gốc từ tác giả cá nhân. Việc sử dụng không có sự cho phép có thể vi phạm bản quyền.' :
                  bestOriginal.domainType === 'news' ?
                    'Hình ảnh từ trang tin tức. Có thể cần xin phép hoặc trích nguồn phù hợp.' :
                    'Nguồn gốc không rõ ràng. Cần thận trọng khi sử dụng.'}
                </p>
                
                <div className="text-sm">
                  <strong className="text-foreground">Khuyến nghị:</strong>
                  <ul className="list-disc list-inside text-muted-foreground mt-1 space-y-1" data-testid="recommendations">
                    {bestOriginal.domainType === 'stock' ? (
                      <>
                        <li>Kiểm tra license cụ thể trên trang {hostname}</li>
                        <li>Mua license phù hợp nếu cần thiết</li>
                        <li>Đảm bảo tuân thủ các điều khoản sử dụng</li>
                      </>
                    ) : bestOriginal.domainType === 'author' ? (
                      <>
                        <li>Liên hệ trực tiếp với tác giả qua {hostname}</li>
                        <li>Xin phép sử dụng và thỏa thuận điều khoản license</li>
                        <li>Xem xét sử dụng ảnh stock thay thế nếu không thể liên hệ được</li>
                      </>
                    ) : (
                      <>
                        <li>Tìm hiểu thêm về nguồn gốc và quyền sở hữu</li>
                        <li>Xem xét sử dụng hình ảnh có license rõ ràng</li>
                        <li>Tham khảo ý kiến chuyên gia pháp lý</li>
                      </>
                    )}
                  </ul>
                </div>
              </div>
              
              {/* Contact Information */}
              {bestOriginal.domainType === 'author' && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <h4 className="font-medium text-foreground mb-2 flex items-center">
                    <Info className="text-blue-600 mr-2" size={16} />
                    Thông tin liên hệ
                  </h4>
                  <div className="text-sm space-y-2" data-testid="contact-info">
                    <p><strong>Website:</strong> {hostname}</p>
                    <p><strong>URL gốc:</strong> 
                      <a 
                        href={bestOriginal.url} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline ml-1"
                      >
                        {bestOriginal.url}
                      </a>
                    </p>
                    <p><strong>Độ tin cậy:</strong> {Math.round(bestOriginal.confidence * 100)}%</p>
                    <p><strong>Loại license:</strong> Cần xác nhận với tác giả</p>
                  </div>
                </div>
              )}
            </div>
            
            <div className="mt-4 pt-4 border-t border-border">
              <p className="text-xs text-muted-foreground flex items-start">
                <AlertTriangle className="mr-1 mt-0.5 flex-shrink-0" size={12} />
                Lưu ý: Kết quả này chỉ mang tính chất tham khảo kỹ thuật. 
                Vui lòng tham khảo ý kiến chuyên gia pháp lý để có quyết định cuối cùng về việc sử dụng hình ảnh.
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

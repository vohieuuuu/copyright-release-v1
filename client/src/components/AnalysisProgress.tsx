import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Loader2, Check, Clock, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AnalysisStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
}

interface AnalysisProgressProps {
  steps: AnalysisStep[];
  currentStep?: string;
  processingTime: number;
  estimatedTime: number;
}

const defaultSteps: AnalysisStep[] = [
  { id: 'exif', label: 'Trích xuất EXIF metadata', status: 'pending' },
  { id: 'phash', label: 'Tạo pHash fingerprint', status: 'pending' },
  { id: 'vision', label: 'Google Vision Web Detection', status: 'pending' },
  { id: 'wayback', label: 'Wayback Machine CDX API', status: 'pending' },
  { id: 'metadata', label: 'Thu thập metadata', status: 'pending' },
];

export function AnalysisProgress({ 
  steps = defaultSteps, 
  currentStep, 
  processingTime, 
  estimatedTime 
}: AnalysisProgressProps) {
  const completedSteps = steps.filter(step => step.status === 'completed').length;
  const progress = (completedSteps / steps.length) * 100;

  const getStepIcon = (step: AnalysisStep) => {
    switch (step.status) {
      case 'completed':
        return <Check className="text-secondary" size={16} />;
      case 'running':
        return <Loader2 className="text-primary animate-spin" size={16} />;
      case 'failed':
        return <AlertCircle className="text-destructive" size={16} />;
      default:
        return <Clock className="text-muted-foreground" size={16} />;
    }
  };

  return (
    <Card className="border border-border shadow-sm" data-testid="progress-card">
      <CardContent className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-foreground flex items-center">
            <Loader2 className="text-primary mr-2 animate-spin" size={20} />
            Đang phân tích hình ảnh
          </h3>
          <div className="text-sm text-muted-foreground" data-testid="progress-time">
            {Math.round(processingTime / 1000)}s / {Math.round(estimatedTime / 1000)}s
          </div>
        </div>

        <div className="mb-4">
          <Progress value={progress} className="h-2" data-testid="progress-bar" />
          <div className="flex justify-between text-xs text-muted-foreground mt-1">
            <span>{completedSteps} hoàn thành</span>
            <span>{Math.round(progress)}%</span>
          </div>
        </div>
        
        <div className="space-y-3">
          {steps.map((step) => (
            <div 
              key={step.id} 
              className="flex items-center justify-between"
              data-testid={`step-${step.id}`}
            >
              <span className={cn(
                "text-sm",
                step.status === 'completed' ? "text-foreground" : 
                step.status === 'running' ? "text-foreground" :
                step.status === 'failed' ? "text-destructive" : "text-muted-foreground"
              )}>
                {step.label}
              </span>
              {getStepIcon(step)}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

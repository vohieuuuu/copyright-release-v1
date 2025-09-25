import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { nanoid } from 'nanoid';
import { 
  ErrorCode, 
  ErrorCategory,
  ApiError, 
  ERROR_HTTP_STATUS_MAP, 
  ERROR_CATEGORY_MAP,
  ERROR_USER_MESSAGES,
  ERROR_TECHNICAL_DETAILS,
  isRetryableError
} from '@shared/errorTypes';

/**
 * Production-ready error handling middleware
 * Provides consistent error format and machine-actionable responses
 */

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly category: ErrorCategory;
  public readonly fields?: Array<{ field: string; value?: unknown; constraint?: string }>;
  public readonly retryable: boolean;
  public readonly originalError?: Error;

  constructor(
    code: ErrorCode,
    message?: string,
    fields?: Array<{ field: string; value?: unknown; constraint?: string }>,
    originalError?: Error
  ) {
    super(message || ERROR_USER_MESSAGES[code]);
    this.name = 'AppError';
    this.code = code;
    this.category = ERROR_CATEGORY_MAP[code];
    this.fields = fields;
    this.retryable = isRetryableError(code);
    this.originalError = originalError;

    // Maintain proper stack trace
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, AppError);
    }
  }

  public getHttpStatus(): number {
    return ERROR_HTTP_STATUS_MAP[this.code];
  }

  public toApiError(requestId?: string): ApiError {
    return {
      error: {
        code: this.code,
        category: this.category,
        message: ERROR_USER_MESSAGES[this.code],
        detail: ERROR_TECHNICAL_DETAILS[this.code],
        fields: this.fields,
        requestId,
        timestamp: new Date().toISOString(),
        retryable: this.retryable,
      },
      success: false,
    };
  }
}

// Helper functions to create specific error types
export function createValidationError(
  message: string,
  fields?: Array<{ field: string; value?: unknown; constraint?: string }>
): AppError {
  return new AppError(ErrorCode.INVALID_FORMAT, message, fields);
}

export function createNotFoundError(resource: string): AppError {
  if (resource === 'query') return new AppError(ErrorCode.QUERY_NOT_FOUND);
  if (resource === 'job') return new AppError(ErrorCode.JOB_NOT_FOUND);
  if (resource === 'file') return new AppError(ErrorCode.FILE_NOT_FOUND);
  return new AppError(ErrorCode.QUERY_NOT_FOUND);
}

export function createTimeoutError(context: string): AppError {
  if (context.includes('analysis')) return new AppError(ErrorCode.ANALYSIS_TIMEOUT);
  if (context.includes('provider')) return new AppError(ErrorCode.PROVIDER_TIMEOUT);
  return new AppError(ErrorCode.REQUEST_TIMEOUT);
}

export function createExternalServiceError(service: string, originalError?: Error): AppError {
  if (service.includes('vision')) return new AppError(ErrorCode.VISION_API_ERROR, undefined, undefined, originalError);
  if (service.includes('wayback')) return new AppError(ErrorCode.WAYBACK_API_ERROR, undefined, undefined, originalError);
  return new AppError(ErrorCode.EXTERNAL_API_UNAVAILABLE, undefined, undefined, originalError);
}

// Convert Zod validation errors to AppError with field details
export function handleZodError(zodError: ZodError): AppError {
  const fields = zodError.issues.map(issue => ({
    field: issue.path.join('.'),
    value: undefined, // Don't expose sensitive values
    constraint: issue.message,
  }));

  return new AppError(ErrorCode.INVALID_FORMAT, 'Dữ liệu đầu vào không hợp lệ', fields);
}

// Convert unknown errors to standardized AppError
export function normalizeError(error: unknown, context?: string): AppError {
  // Already an AppError - pass through
  if (error instanceof AppError) {
    return error;
  }

  // Zod validation error
  if (error instanceof ZodError) {
    return handleZodError(error);
  }

  // Standard Error with message analysis
  if (error instanceof Error) {
    const message = error.message.toLowerCase();

    // File/upload errors
    if (message.includes('file too large')) {
      return new AppError(ErrorCode.FILE_TOO_LARGE, undefined, undefined, error);
    }
    if (message.includes('định dạng')) {
      return new AppError(ErrorCode.INVALID_IMAGE_FORMAT, undefined, undefined, error);
    }

    // Network/URL errors  
    if (message.includes('url') || message.includes('protocol')) {
      return new AppError(ErrorCode.INVALID_URL, undefined, undefined, error);
    }
    if (message.includes('private') || message.includes('network')) {
      return new AppError(ErrorCode.PRIVATE_NETWORK_ACCESS, undefined, undefined, error);
    }

    // Timeout errors
    if (message.includes('timeout') || message.includes('timed out')) {
      return createTimeoutError(context || message);
    }

    // Database errors
    if (message.includes('database') || message.includes('postgresql') || message.includes('connection')) {
      return new AppError(ErrorCode.DATABASE_CONNECTION_ERROR, undefined, undefined, error);
    }

    // Queue errors
    if (message.includes('redis') || message.includes('queue') || message.includes('bull')) {
      return new AppError(ErrorCode.QUEUE_CONNECTION_ERROR, undefined, undefined, error);
    }

    // External service errors
    if (message.includes('vision') || message.includes('google')) {
      return new AppError(ErrorCode.VISION_API_ERROR, undefined, undefined, error);
    }
    if (message.includes('wayback') || message.includes('archive')) {
      return new AppError(ErrorCode.WAYBACK_API_ERROR, undefined, undefined, error);
    }

    // Image processing errors
    if (message.includes('sharp') || message.includes('image') || message.includes('phash')) {
      return new AppError(ErrorCode.IMAGE_ANALYSIS_FAILED, undefined, undefined, error);
    }

    // Default to internal server error for unhandled Error instances
    return new AppError(ErrorCode.INTERNAL_SERVER_ERROR, undefined, undefined, error);
  }

  // Non-Error objects (strings, etc.)
  const errorMessage = typeof error === 'string' ? error : 'Unknown error';
  return new AppError(ErrorCode.INTERNAL_SERVER_ERROR, errorMessage);
}

/**
 * Global error handling middleware
 * Must be the last middleware in the chain
 */
export function errorHandler(
  error: unknown, 
  req: Request, 
  res: Response, 
  next: NextFunction
): void {
  // Avoid double handling
  if (res.headersSent) {
    return next(error);
  }

  // Generate request ID for correlation
  const requestId = req.headers['x-request-id'] as string || nanoid();

  // Normalize error to AppError
  const appError = normalizeError(error, req.path);

  // Log error for monitoring
  console.error('🚨 API Error:', {
    requestId,
    path: req.path,
    method: req.method,
    code: appError.code,
    category: appError.category,
    message: appError.message,
    stack: appError.originalError?.stack || appError.stack,
    retryable: appError.retryable,
  });

  // Send structured error response
  const httpStatus = appError.getHttpStatus();
  const apiError = appError.toApiError(requestId);

  res.status(httpStatus).json(apiError);
}

/**
 * 404 Not Found handler for unmatched routes
 */
export function notFoundHandler(req: Request, res: Response): void {
  const requestId = req.headers['x-request-id'] as string || nanoid();
  
  const apiError: ApiError = {
    error: {
      code: ErrorCode.QUERY_NOT_FOUND,
      category: ErrorCategory.NOT_FOUND,
      message: 'Endpoint không tồn tại',
      detail: `Route ${req.method} ${req.path} not found`,
      requestId,
      timestamp: new Date().toISOString(),
      retryable: false,
    },
    success: false,
  };

  res.status(404).json(apiError);
}

/**
 * Async error wrapper for route handlers
 * Catches async errors and passes to error middleware
 */
export function asyncHandler<T extends Request, U extends Response>(
  fn: (req: T, res: U, next: NextFunction) => Promise<void>
) {
  return (req: T, res: U, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// Helper function to send standardized success responses
export function sendSuccess<T>(
  res: Response,
  data: T,
  message?: string,
  statusCode = 200
): void {
  res.status(statusCode).json({
    success: true,
    data,
    message,
    timestamp: new Date().toISOString(),
  });
}
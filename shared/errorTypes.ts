import { z } from "zod";

/**
 * Production-ready error taxonomy for Image Origin Tracker
 * Provides machine-actionable error codes with consistent format
 */

export const ErrorCategory = {
  // Client errors - invalid input or usage
  VALIDATION: 'VALIDATION',
  AUTHENTICATION: 'AUTHENTICATION', 
  AUTHORIZATION: 'AUTHORIZATION',
  RATE_LIMIT: 'RATE_LIMIT',
  
  // Resource errors - requested resources
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  
  // External service errors
  EXTERNAL_SERVICE: 'EXTERNAL_SERVICE',
  TIMEOUT: 'TIMEOUT',
  
  // Server/infrastructure errors
  SERVER_ERROR: 'SERVER_ERROR',
  DATABASE_ERROR: 'DATABASE_ERROR',
  QUEUE_ERROR: 'QUEUE_ERROR',
  
  // Processing errors
  IMAGE_PROCESSING: 'IMAGE_PROCESSING',
  ANALYSIS_ERROR: 'ANALYSIS_ERROR',
} as const;

export type ErrorCategory = typeof ErrorCategory[keyof typeof ErrorCategory];

export const ErrorCode = {
  // Validation errors (400)
  MISSING_REQUIRED_FIELD: 'MISSING_REQUIRED_FIELD',
  INVALID_FORMAT: 'INVALID_FORMAT', 
  INVALID_URL: 'INVALID_URL',
  INVALID_IMAGE_FORMAT: 'INVALID_IMAGE_FORMAT',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',
  FIELD_TOO_LONG: 'FIELD_TOO_LONG',
  
  // Security errors (400/403)
  PRIVATE_NETWORK_ACCESS: 'PRIVATE_NETWORK_ACCESS',
  UNSAFE_PROTOCOL: 'UNSAFE_PROTOCOL',
  RATE_LIMITED: 'RATE_LIMITED',
  
  // Resource errors (404)
  QUERY_NOT_FOUND: 'QUERY_NOT_FOUND',
  JOB_NOT_FOUND: 'JOB_NOT_FOUND',
  FILE_NOT_FOUND: 'FILE_NOT_FOUND',
  
  // Conflict errors (409)
  RESOURCE_ALREADY_EXISTS: 'RESOURCE_ALREADY_EXISTS',
  
  // Timeout errors (408)
  REQUEST_TIMEOUT: 'REQUEST_TIMEOUT',
  ANALYSIS_TIMEOUT: 'ANALYSIS_TIMEOUT',
  PROVIDER_TIMEOUT: 'PROVIDER_TIMEOUT',
  
  // External service errors (502/503)
  VISION_API_ERROR: 'VISION_API_ERROR',
  WAYBACK_API_ERROR: 'WAYBACK_API_ERROR',
  EXTERNAL_API_UNAVAILABLE: 'EXTERNAL_API_UNAVAILABLE',
  
  // Server errors (500)
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',
  DATABASE_CONNECTION_ERROR: 'DATABASE_CONNECTION_ERROR',
  QUEUE_CONNECTION_ERROR: 'QUEUE_CONNECTION_ERROR',
  
  // Processing errors (422)
  IMAGE_ANALYSIS_FAILED: 'IMAGE_ANALYSIS_FAILED',
  METADATA_EXTRACTION_FAILED: 'METADATA_EXTRACTION_FAILED',
  SCORING_FAILED: 'SCORING_FAILED',
  UNSUPPORTED_EXPORT_FORMAT: 'UNSUPPORTED_EXPORT_FORMAT',
  
  // Health check specific errors (503)
  SERVICE_DEGRADED: 'SERVICE_DEGRADED',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export type ErrorCode = typeof ErrorCode[keyof typeof ErrorCode];

// Error metadata for additional context
export const ErrorFieldSchema = z.object({
  field: z.string(),
  value: z.unknown().optional(),
  constraint: z.string().optional(),
});

export type ErrorField = z.infer<typeof ErrorFieldSchema>;

// Standardized error response format
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(), // ErrorCode enum value
    category: z.string(), // ErrorCategory enum value
    message: z.string(), // Human-readable message (Vietnamese for user-facing)
    detail: z.string().optional(), // Technical detail (English for debugging)
    fields: z.array(ErrorFieldSchema).optional(), // Field-specific validation errors
    requestId: z.string().optional(), // For tracking/correlation
    timestamp: z.string(), // ISO 8601 timestamp
    retryable: z.boolean().default(false), // Whether client should retry
  }),
  success: z.literal(false),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;

// Error mapping: ErrorCode -> HTTP Status Code
export const ERROR_HTTP_STATUS_MAP: Record<ErrorCode, number> = {
  // 400 - Bad Request
  [ErrorCode.MISSING_REQUIRED_FIELD]: 400,
  [ErrorCode.INVALID_FORMAT]: 400,
  [ErrorCode.INVALID_URL]: 400,
  [ErrorCode.INVALID_IMAGE_FORMAT]: 400,
  [ErrorCode.FILE_TOO_LARGE]: 400,
  [ErrorCode.FIELD_TOO_LONG]: 400,
  [ErrorCode.PRIVATE_NETWORK_ACCESS]: 400,
  [ErrorCode.UNSAFE_PROTOCOL]: 400,
  
  // 404 - Not Found
  [ErrorCode.QUERY_NOT_FOUND]: 404,
  [ErrorCode.JOB_NOT_FOUND]: 404,
  [ErrorCode.FILE_NOT_FOUND]: 404,
  
  // 408 - Request Timeout
  [ErrorCode.REQUEST_TIMEOUT]: 408,
  [ErrorCode.ANALYSIS_TIMEOUT]: 408,
  [ErrorCode.PROVIDER_TIMEOUT]: 408,
  
  // 409 - Conflict
  [ErrorCode.RESOURCE_ALREADY_EXISTS]: 409,
  
  // 422 - Unprocessable Entity
  [ErrorCode.IMAGE_ANALYSIS_FAILED]: 422,
  [ErrorCode.METADATA_EXTRACTION_FAILED]: 422,
  [ErrorCode.SCORING_FAILED]: 422,
  [ErrorCode.UNSUPPORTED_EXPORT_FORMAT]: 422,
  
  // 429 - Too Many Requests
  [ErrorCode.RATE_LIMITED]: 429,
  
  // 500 - Internal Server Error
  [ErrorCode.INTERNAL_SERVER_ERROR]: 500,
  [ErrorCode.DATABASE_CONNECTION_ERROR]: 500,
  [ErrorCode.QUEUE_CONNECTION_ERROR]: 500,
  
  // 502 - Bad Gateway
  [ErrorCode.VISION_API_ERROR]: 502,
  [ErrorCode.WAYBACK_API_ERROR]: 502,
  
  // 503 - Service Unavailable
  [ErrorCode.EXTERNAL_API_UNAVAILABLE]: 503,
  [ErrorCode.SERVICE_DEGRADED]: 503,
  [ErrorCode.SERVICE_UNAVAILABLE]: 503,
};

// Error category mapping for classification
export const ERROR_CATEGORY_MAP: Record<ErrorCode, ErrorCategory> = {
  // Validation
  [ErrorCode.MISSING_REQUIRED_FIELD]: ErrorCategory.VALIDATION,
  [ErrorCode.INVALID_FORMAT]: ErrorCategory.VALIDATION,
  [ErrorCode.INVALID_URL]: ErrorCategory.VALIDATION,
  [ErrorCode.INVALID_IMAGE_FORMAT]: ErrorCategory.VALIDATION,
  [ErrorCode.FILE_TOO_LARGE]: ErrorCategory.VALIDATION,
  [ErrorCode.FIELD_TOO_LONG]: ErrorCategory.VALIDATION,
  [ErrorCode.PRIVATE_NETWORK_ACCESS]: ErrorCategory.VALIDATION,
  [ErrorCode.UNSAFE_PROTOCOL]: ErrorCategory.VALIDATION,
  [ErrorCode.UNSUPPORTED_EXPORT_FORMAT]: ErrorCategory.VALIDATION,
  
  // Not Found
  [ErrorCode.QUERY_NOT_FOUND]: ErrorCategory.NOT_FOUND,
  [ErrorCode.JOB_NOT_FOUND]: ErrorCategory.NOT_FOUND,
  [ErrorCode.FILE_NOT_FOUND]: ErrorCategory.NOT_FOUND,
  
  // Conflict
  [ErrorCode.RESOURCE_ALREADY_EXISTS]: ErrorCategory.CONFLICT,
  
  // Timeout
  [ErrorCode.REQUEST_TIMEOUT]: ErrorCategory.TIMEOUT,
  [ErrorCode.ANALYSIS_TIMEOUT]: ErrorCategory.TIMEOUT,
  [ErrorCode.PROVIDER_TIMEOUT]: ErrorCategory.TIMEOUT,
  
  // Rate Limit
  [ErrorCode.RATE_LIMITED]: ErrorCategory.RATE_LIMIT,
  
  // External Service
  [ErrorCode.VISION_API_ERROR]: ErrorCategory.EXTERNAL_SERVICE,
  [ErrorCode.WAYBACK_API_ERROR]: ErrorCategory.EXTERNAL_SERVICE,
  [ErrorCode.EXTERNAL_API_UNAVAILABLE]: ErrorCategory.EXTERNAL_SERVICE,
  
  // Server Error
  [ErrorCode.INTERNAL_SERVER_ERROR]: ErrorCategory.SERVER_ERROR,
  [ErrorCode.SERVICE_DEGRADED]: ErrorCategory.SERVER_ERROR,
  [ErrorCode.SERVICE_UNAVAILABLE]: ErrorCategory.SERVER_ERROR,
  
  // Database Error  
  [ErrorCode.DATABASE_CONNECTION_ERROR]: ErrorCategory.DATABASE_ERROR,
  
  // Queue Error
  [ErrorCode.QUEUE_CONNECTION_ERROR]: ErrorCategory.QUEUE_ERROR,
  
  // Processing Error
  [ErrorCode.IMAGE_ANALYSIS_FAILED]: ErrorCategory.ANALYSIS_ERROR,
  [ErrorCode.METADATA_EXTRACTION_FAILED]: ErrorCategory.ANALYSIS_ERROR,
  [ErrorCode.SCORING_FAILED]: ErrorCategory.ANALYSIS_ERROR,
};

// User-friendly Vietnamese messages
export const ERROR_USER_MESSAGES: Record<ErrorCode, string> = {
  [ErrorCode.MISSING_REQUIRED_FIELD]: 'Thiếu thông tin bắt buộc',
  [ErrorCode.INVALID_FORMAT]: 'Định dạng dữ liệu không hợp lệ',
  [ErrorCode.INVALID_URL]: 'URL không hợp lệ',
  [ErrorCode.INVALID_IMAGE_FORMAT]: 'Định dạng hình ảnh không được hỗ trợ',
  [ErrorCode.FILE_TOO_LARGE]: 'File quá lớn (tối đa 10MB)',
  [ErrorCode.FIELD_TOO_LONG]: 'Dữ liệu nhập vào quá dài',
  [ErrorCode.PRIVATE_NETWORK_ACCESS]: 'Không thể truy cập mạng nội bộ',
  [ErrorCode.UNSAFE_PROTOCOL]: 'Chỉ hỗ trợ HTTP và HTTPS',
  [ErrorCode.QUERY_NOT_FOUND]: 'Không tìm thấy truy vấn',
  [ErrorCode.JOB_NOT_FOUND]: 'Không tìm thấy công việc',
  [ErrorCode.FILE_NOT_FOUND]: 'Không tìm thấy file',
  [ErrorCode.RESOURCE_ALREADY_EXISTS]: 'Tài nguyên đã tồn tại',
  [ErrorCode.REQUEST_TIMEOUT]: 'Yêu cầu quá thời gian chờ',
  [ErrorCode.ANALYSIS_TIMEOUT]: 'Phân tích hình ảnh quá thời gian',
  [ErrorCode.PROVIDER_TIMEOUT]: 'Dịch vụ tìm kiếm quá thời gian',
  [ErrorCode.RATE_LIMITED]: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
  [ErrorCode.VISION_API_ERROR]: 'Lỗi dịch vụ Google Vision',
  [ErrorCode.WAYBACK_API_ERROR]: 'Lỗi dịch vụ Wayback Machine',
  [ErrorCode.EXTERNAL_API_UNAVAILABLE]: 'Dịch vụ bên ngoài không khả dụng',
  [ErrorCode.INTERNAL_SERVER_ERROR]: 'Lỗi hệ thống, vui lòng thử lại',
  [ErrorCode.DATABASE_CONNECTION_ERROR]: 'Lỗi kết nối cơ sở dữ liệu',
  [ErrorCode.QUEUE_CONNECTION_ERROR]: 'Lỗi hệ thống xử lý',
  [ErrorCode.IMAGE_ANALYSIS_FAILED]: 'Không thể phân tích hình ảnh',
  [ErrorCode.METADATA_EXTRACTION_FAILED]: 'Không thể trích xuất metadata',
  [ErrorCode.SCORING_FAILED]: 'Không thể tính điểm độ tin cậy',
  [ErrorCode.UNSUPPORTED_EXPORT_FORMAT]: 'Định dạng xuất không được hỗ trợ',
  [ErrorCode.SERVICE_DEGRADED]: 'Dịch vụ đang hoạt động hạn chế',
  [ErrorCode.SERVICE_UNAVAILABLE]: 'Dịch vụ tạm thời không khả dụng',
};

// Technical detail messages (English for debugging)
export const ERROR_TECHNICAL_DETAILS: Record<ErrorCode, string> = {
  [ErrorCode.MISSING_REQUIRED_FIELD]: 'Required field validation failed',
  [ErrorCode.INVALID_FORMAT]: 'Input format validation failed',
  [ErrorCode.INVALID_URL]: 'URL format validation failed',
  [ErrorCode.INVALID_IMAGE_FORMAT]: 'Unsupported image MIME type',
  [ErrorCode.FILE_TOO_LARGE]: 'File size exceeds maximum limit (10MB)',
  [ErrorCode.FIELD_TOO_LONG]: 'Field length exceeds maximum allowed',
  [ErrorCode.PRIVATE_NETWORK_ACCESS]: 'SSRF protection: private network detected',
  [ErrorCode.UNSAFE_PROTOCOL]: 'Only HTTP/HTTPS protocols allowed',
  [ErrorCode.QUERY_NOT_FOUND]: 'Query ID not found in database',
  [ErrorCode.JOB_NOT_FOUND]: 'Job ID not found in queue system',
  [ErrorCode.FILE_NOT_FOUND]: 'File path not found on filesystem',
  [ErrorCode.RESOURCE_ALREADY_EXISTS]: 'Resource with identifier already exists',
  [ErrorCode.REQUEST_TIMEOUT]: 'Request exceeded timeout threshold',
  [ErrorCode.ANALYSIS_TIMEOUT]: 'Image analysis worker timeout',
  [ErrorCode.PROVIDER_TIMEOUT]: 'Search provider API timeout',
  [ErrorCode.RATE_LIMITED]: 'Rate limit exceeded for client',
  [ErrorCode.VISION_API_ERROR]: 'Google Cloud Vision API error',
  [ErrorCode.WAYBACK_API_ERROR]: 'Internet Archive Wayback API error',
  [ErrorCode.EXTERNAL_API_UNAVAILABLE]: 'External service unavailable',
  [ErrorCode.INTERNAL_SERVER_ERROR]: 'Unhandled server exception',
  [ErrorCode.DATABASE_CONNECTION_ERROR]: 'PostgreSQL connection failure',
  [ErrorCode.QUEUE_CONNECTION_ERROR]: 'Redis/BullMQ connection failure',
  [ErrorCode.IMAGE_ANALYSIS_FAILED]: 'Sharp/ExifReader processing error',
  [ErrorCode.METADATA_EXTRACTION_FAILED]: 'Web scraping/metadata parsing error',
  [ErrorCode.SCORING_FAILED]: 'Confidence scoring algorithm error',
  [ErrorCode.UNSUPPORTED_EXPORT_FORMAT]: 'Export format not in allowed list',
  [ErrorCode.SERVICE_DEGRADED]: 'Dependency health check degraded',
  [ErrorCode.SERVICE_UNAVAILABLE]: 'Critical dependency unavailable',
};

// Helper function to check if error is retryable
export function isRetryableError(errorCode: ErrorCode): boolean {
  const retryableErrors: ErrorCode[] = [
    ErrorCode.REQUEST_TIMEOUT,
    ErrorCode.ANALYSIS_TIMEOUT,
    ErrorCode.PROVIDER_TIMEOUT,
    ErrorCode.VISION_API_ERROR,
    ErrorCode.WAYBACK_API_ERROR,
    ErrorCode.EXTERNAL_API_UNAVAILABLE,
    ErrorCode.DATABASE_CONNECTION_ERROR,
    ErrorCode.QUEUE_CONNECTION_ERROR,
    ErrorCode.SERVICE_DEGRADED,
    ErrorCode.INTERNAL_SERVER_ERROR,
  ];
  
  return retryableErrors.includes(errorCode);
}
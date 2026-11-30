/**
 * TypeScript Types for Error Handling System
 */

import type { ErrorCode, ErrorDefinition } from './codes';

/**
 * Details for individual validation errors
 */
export interface ValidationDetail {
  field: string;
  message: string;
  code?: string;
  received?: unknown;
  expected?: string;
}

/**
 * The error object structure in API responses
 */
export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  field?: string;
  details?: ValidationDetail[];
  resource?: string;
  context?: Record<string, unknown>;
}

/**
 * Full API error response structure
 */
export interface ApiErrorResponse {
  error: ApiErrorBody;
}

/**
 * Full API success response structure
 */
export interface ApiSuccessResponse<T> {
  data: T;
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
    hasMore?: boolean;
    /** Outbox list: items awaiting review, and when the oldest began waiting. */
    waiting?: number;
    oldestWaitingAt?: string | Date | null;
    /** Auto-run activity: AI actions behind the filtered rows. */
    aiActionsTotal?: number;
    /** Outbox list: the tab badges, and the choices for the filter bar, for the whole outbox. */
    counts?: object;
    facets?: object;
  };
}

/**
 * Union type for all API responses
 */
export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

/**
 * Options for creating an ApiError
 */
export interface ApiErrorOptions {
  /** Override the default error message */
  message?: string;
  /** Field that caused the error (for validation errors) */
  field?: string;
  /** Detailed validation errors */
  details?: ValidationDetail[];
  /** Resource type that wasn't found/conflicted */
  resource?: string;
  /** Additional context for debugging */
  context?: Record<string, unknown>;
}

/**
 * Type guard to check if a response is an error response
 */
export function isApiErrorResponse(response: unknown): response is ApiErrorResponse {
  return (
    typeof response === 'object' &&
    response !== null &&
    'error' in response &&
    typeof (response as ApiErrorResponse).error === 'object' &&
    (response as ApiErrorResponse).error !== null &&
    'code' in (response as ApiErrorResponse).error &&
    'message' in (response as ApiErrorResponse).error
  );
}

/**
 * Type guard to check if a response is a success response
 */
export function isApiSuccessResponse<T>(response: unknown): response is ApiSuccessResponse<T> {
  return (
    typeof response === 'object' &&
    response !== null &&
    'data' in response
  );
}

/**
 * HTTP status code type
 */
export type HttpStatusCode = ErrorDefinition['status'];

/**
 * Error severity levels for logging/monitoring
 */
export type ErrorSeverity = 'low' | 'medium' | 'high' | 'critical';

/**
 * Map error code ranges to severity
 */
export function getErrorSeverity(code: ErrorCode): ErrorSeverity {
  const numericCode = parseInt(code.slice(1), 10);

  if (numericCode >= 5000) return 'critical'; // Server errors
  if (numericCode >= 4000) return 'medium';   // Logic errors
  if (numericCode >= 3000) return 'low';      // Resource errors
  if (numericCode >= 2000) return 'medium';   // Auth errors
  return 'low';                               // Validation errors
}

/**
 * Error category based on code range
 */
export type ErrorCategory =
  | 'validation'
  | 'authentication'
  | 'resource'
  | 'logic'
  | 'server';

/**
 * Get error category from code
 */
export function getErrorCategory(code: ErrorCode): ErrorCategory {
  const numericCode = parseInt(code.slice(1), 10);

  if (numericCode >= 5000) return 'server';
  if (numericCode >= 4000) return 'logic';
  if (numericCode >= 3000) return 'resource';
  if (numericCode >= 2000) return 'authentication';
  return 'validation';
}

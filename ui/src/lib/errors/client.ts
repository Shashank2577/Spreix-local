/**
 * Frontend Error Handling Utilities
 *
 * Client-side utilities for handling API errors and displaying
 * user-friendly notifications using sonner toast.
 */

'use client';

import { apiFetch as spreixFetch } from '@/lib/http';
import { toast } from 'sonner';
import { isValidErrorCode, type ErrorCode } from './codes';
import type { ApiErrorBody, ApiErrorResponse, ApiSuccessResponse } from './types';
import { isApiErrorResponse } from './types';

/**
 * Custom error class for client-side API errors
 */
export class ClientApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly field?: string;
  readonly details?: ApiErrorBody['details'];
  readonly resource?: string;

  constructor(errorBody: ApiErrorBody, status: number) {
    super(errorBody.message);
    this.name = 'ClientApiError';
    this.code = errorBody.code;
    this.status = status;
    this.field = errorBody.field;
    this.details = errorBody.details;
    this.resource = errorBody.resource;
  }
}

/**
 * Display an error toast with the error code
 */
export function showError(error: ApiErrorBody): void {
  const description = error.field
    ? `Field: ${error.field}`
    : error.details?.length
      ? error.details.map((d) => `${d.field}: ${d.message}`).join('\n')
      : undefined;

  toast.error(error.message, {
    description,
    duration: 5000,
    action: {
      label: error.code,
      onClick: () => {
        // Copy error code to clipboard for debugging
        navigator.clipboard.writeText(error.code);
        toast.info('Error code copied to clipboard');
      },
    },
  });
}

/**
 * Display a success toast
 */
export function showSuccess(message: string, description?: string): void {
  toast.success(message, {
    description,
    duration: 3000,
  });
}

/**
 * Display an info toast
 */
export function showInfo(message: string, description?: string): void {
  toast.info(message, {
    description,
    duration: 3000,
  });
}

/**
 * Display a warning toast
 */
export function showWarning(message: string, description?: string): void {
  toast.warning(message, {
    description,
    duration: 4000,
  });
}

/**
 * Handle an API response error by throwing a ClientApiError
 */
export async function handleApiError(response: Response): Promise<never> {
  let errorBody: ApiErrorBody;

  try {
    const data = await response.json();
    if (isApiErrorResponse(data)) {
      errorBody = data.error;
    } else {
      // Fallback for non-standard error responses
      errorBody = {
        code: 'E5001' as ErrorCode,
        message: data.error || data.message || 'An unexpected error occurred',
      };
    }
  } catch {
    // Failed to parse JSON response
    errorBody = {
      code: 'E5001' as ErrorCode,
      message: `Request failed with status ${response.status}`,
    };
  }

  throw new ClientApiError(errorBody, response.status);
}

/**
 * Fetch wrapper that handles API errors automatically
 *
 * @example
 * ```ts
 * try {
 *   const data = await apiFetch<Project[]>('/api/projects');
 *   // data is typed as Project[]
 * } catch (error) {
 *   if (error instanceof ClientApiError) {
 *     showError(error);
 *   }
 * }
 * ```
 */
export async function apiFetch<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const response = await spreixFetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
    ...options,
  });

  if (!response.ok) {
    await handleApiError(response);
  }

  const data = await response.json();

  // Handle both wrapped and unwrapped responses
  if ('data' in data) {
    return data.data as T;
  }

  return data as T;
}

/**
 * Fetch wrapper that shows error toast automatically
 *
 * @example
 * ```ts
 * const data = await apiFetchWithToast<Project[]>('/api/projects');
 * // Errors are automatically shown as toasts
 * ```
 */
export async function apiFetchWithToast<T>(
  url: string,
  options?: RequestInit
): Promise<T | null> {
  try {
    return await apiFetch<T>(url, options);
  } catch (error) {
    if (error instanceof ClientApiError) {
      showError({
        code: error.code,
        message: error.message,
        field: error.field,
        details: error.details,
      });
    } else if (error instanceof Error) {
      showError({
        code: 'E5001' as ErrorCode,
        message: error.message,
      });
    } else {
      showError({
        code: 'E5001' as ErrorCode,
        message: 'An unexpected error occurred',
      });
    }
    return null;
  }
}

/**
 * Check if an error is a specific error code
 */
export function isErrorCode(error: unknown, code: ErrorCode): boolean {
  if (error instanceof ClientApiError) {
    return error.code === code;
  }
  return false;
}

/**
 * Check if an error is in a specific error category
 */
export function isErrorCategory(
  error: unknown,
  category: 'validation' | 'auth' | 'resource' | 'logic' | 'server'
): boolean {
  if (!(error instanceof ClientApiError)) return false;

  const numericCode = parseInt(error.code.slice(1), 10);

  switch (category) {
    case 'validation':
      return numericCode >= 1000 && numericCode < 2000;
    case 'auth':
      return numericCode >= 2000 && numericCode < 3000;
    case 'resource':
      return numericCode >= 3000 && numericCode < 4000;
    case 'logic':
      return numericCode >= 4000 && numericCode < 5000;
    case 'server':
      return numericCode >= 5000;
    default:
      return false;
  }
}

/**
 * Get user-friendly error message based on error code
 * Falls back to the original message if code is unknown
 */
export function getUserFriendlyMessage(error: ClientApiError): string {
  // Domain-specific friendly messages
  const friendlyMessages: Partial<Record<ErrorCode, string>> = {
    E2001: 'Please log in to continue',
    E2003: 'Your session has expired. Please log in again',
    E2006: "You don't have permission to perform this action",
    E2009: 'Too many requests. Please wait a moment and try again',
    E3001: 'The requested item could not be found',
    E3101: 'This recording could not be found',
    E3201: 'This task could not be found',
    E3301: 'This project could not be found',
    E3502: 'The bot could not join the meeting. Please check the meeting link',
    E3505: 'The meeting link appears to be invalid',
    E3511: 'Cannot schedule a bot for a meeting that has already passed',
    E5001: 'Something went wrong. Please try again later',
    E5003: 'A required service is temporarily unavailable',
  };

  return friendlyMessages[error.code] || error.message;
}

/**
 * React hook for handling API mutations with loading and error states
 * (To be used with React Query or SWR)
 */
export function createMutationOptions<TData, TError = ClientApiError, TVariables = void>() {
  return {
    onError: (error: TError) => {
      if (error instanceof ClientApiError) {
        showError({
          code: error.code,
          message: error.message,
          field: error.field,
          details: error.details,
        });
      }
    },
  };
}

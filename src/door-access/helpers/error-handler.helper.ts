import { HttpException, HttpStatus } from '@nestjs/common';
import { DoorUnlockStatusResponseType } from '../types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from '../types/unlock-door-response.interface';
import { mapStatusToResponse } from './unlock-door-response.helper';

/**
 * Checks if an error is a network-related error.
 * Network errors include timeout, connection refused, and HTTP 5xx errors.
 *
 * @param error - The error object to check
 * @returns true if the error is network-related, false otherwise
 */
export function isNetworkError(error: any): boolean {
  if (!error) return false;

  // Check error message for network-related keywords
  const message = error?.message || '';
  const hasNetworkKeyword =
    message.includes('network') ||
    message.includes('timeout') ||
    message.includes('ECONNREFUSED');

  // Check HTTP status code (5xx indicates server/network issues)
  const isServerError = error?.status >= 500;

  return hasNetworkKeyword || isServerError;
}

/**
 * Maps a provider error to an appropriate door unlock response.
 * Handles HttpException with preserved status codes, network errors, provisioning errors, and generic errors.
 *
 * @param error - The error object from the provider
 * @returns UnlockDoorResponseWithHttpStatus or null if error doesn't match known patterns
 */
export function mapProviderErrorToResponse(
  error: any,
): UnlockDoorResponseWithHttpStatus | null {
  if (!error) return null;

  // Check if error is an HttpException - preserve its status code
  if (error instanceof HttpException) {
    const status = error.getStatus();
    const response = error.getResponse();
    const message = typeof response === 'string' 
      ? response 
      : (response as any)?.message || error.message;

    // For rate limit errors (429), preserve the status
    if (status === HttpStatus.TOO_MANY_REQUESTS) {
      return {
        status: DoorUnlockStatusResponseType.error,
        httpStatus: HttpStatus.TOO_MANY_REQUESTS,
        success: false,
        msgTitle: 'Rate Limit Exceeded',
        msgDescription: message || 'Too many requests. Please wait before trying again.',
      };
    }

    // For other HttpExceptions, map to appropriate response but preserve status if it's a known error type
    // Otherwise fall through to other checks
  }

  // Check for rate limit errors by status code (non-HttpException)
  if (error?.status === 429 || error?.statusCode === 429) {
    return {
      status: DoorUnlockStatusResponseType.error,
      httpStatus: HttpStatus.TOO_MANY_REQUESTS,
      success: false,
      msgTitle: 'Rate Limit Exceeded',
      msgDescription: error?.message || 'Too many requests. Please wait before trying again.',
    };
  }

  // Check for provisioning errors
  if (error?.message?.includes('not been provisioned')) {
    return mapStatusToResponse(
      DoorUnlockStatusResponseType.error,
      error.message || 'User has not been provisioned for door access',
    );
  }

  // Check for network-related errors
  if (isNetworkError(error)) {
    return mapStatusToResponse(
      DoorUnlockStatusResponseType.network_error,
      error?.message || 'Network error occurred while unlocking door',
    );
  }

  // Generic error fallback
  return mapStatusToResponse(
    DoorUnlockStatusResponseType.error,
    error?.message || 'Failed to unlock door',
  );
}


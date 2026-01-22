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

  // Check for rate limit errors (429) - handle both HttpException and other error types
  const status = error instanceof HttpException
    ? error.getStatus()
    : error?.status || error?.statusCode;

  if (status === HttpStatus.TOO_MANY_REQUESTS || status === 429) {
    // Extract message based on error type
    let message: string;
    if (error instanceof HttpException) {
      const response = error.getResponse();
      message = typeof response === 'string'
        ? response
        : (response as any)?.message || error.message;
    } else {
      message = error?.message || 'Too many requests. Please wait before trying again.';
    }

    return {
      status: DoorUnlockStatusResponseType.error,
      httpStatus: HttpStatus.TOO_MANY_REQUESTS,
      success: false,
      msgTitle: 'Rate Limit Exceeded',
      msgDescription: message,
    };
  }

  // Check for provisioning errors
  if (error?.message?.includes('not been provisioned')) {
    return mapStatusToResponse(
      DoorUnlockStatusResponseType.error,
      {
        message: error.message || 'User has not been provisioned for door access',
      },
    );
  }

  // Check for network-related errors
  if (isNetworkError(error)) {
    return mapStatusToResponse(
      DoorUnlockStatusResponseType.network_error,
      {
        message: error?.message || 'Network error occurred while unlocking door',
      },
    );
  }

  // Generic error fallback
  return mapStatusToResponse(
    DoorUnlockStatusResponseType.error,
    {
      message: error?.message || 'Failed to unlock door',
    },
  );
}


import { HttpException, HttpStatus } from '@nestjs/common';
import * as http from 'http';

/**
 * Maps HTTP status codes to their standard text representations
 */
function getStatusText(status: HttpStatus): string {
  return http.STATUS_CODES[status] ?? 'Error';
}

/**
 * Custom HttpException that includes an error code for client-side error mapping.
 * 
 * This allows client applications to:
 * - Ignore the error message and rely on error codes
 * - Map error codes to their own localized messages
 * - Handle errors consistently across different client applications
 * 
 * @example
 * ```typescript
 * throw new CustomHttpException(
 *   'Subscription cannot be paused',
 *   HttpStatus.FORBIDDEN,
 *   SubscriptionErrorCode.PAUSE_NOT_ALLOWED
 * );
 * ```
 * 
 * Response format:
 * ```json
 * {
 *   "statusCode": 403,
 *   "message": "Subscription cannot be paused",
 *   "error": "Forbidden",
 *   "errorCode": "SUBSCRIPTION_PAUSE_NOT_ALLOWED"
 * }
 * ```
 */
export class CustomHttpException extends HttpException {
  constructor(
    message: string | object | any,
    status: HttpStatus,
    public readonly errorCode: string,
  ) {
    const response = typeof message === 'string'
      ? {
          statusCode: status,
          message,
          error: getStatusText(status),
          errorCode,
        }
      : {
          statusCode: status,
          error: getStatusText(status),
          ...message,
          errorCode,
        };

    super(response, status);
  }

  /**
   * Get the error code associated with this exception
   */
  getErrorCode(): string {
    return this.errorCode;
  }
}


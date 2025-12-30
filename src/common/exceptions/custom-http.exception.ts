import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Maps HTTP status codes to their standard text representations
 */
function getStatusText(status: HttpStatus): string {
  const statusTextMap: Record<number, string> = {
    [HttpStatus.OK]: 'OK',
    [HttpStatus.CREATED]: 'Created',
    [HttpStatus.ACCEPTED]: 'Accepted',
    [HttpStatus.NO_CONTENT]: 'No Content',
    [HttpStatus.BAD_REQUEST]: 'Bad Request',
    [HttpStatus.UNAUTHORIZED]: 'Unauthorized',
    [HttpStatus.PAYMENT_REQUIRED]: 'Payment Required',
    [HttpStatus.FORBIDDEN]: 'Forbidden',
    [HttpStatus.NOT_FOUND]: 'Not Found',
    [HttpStatus.METHOD_NOT_ALLOWED]: 'Method Not Allowed',
    [HttpStatus.NOT_ACCEPTABLE]: 'Not Acceptable',
    [HttpStatus.REQUEST_TIMEOUT]: 'Request Timeout',
    [HttpStatus.CONFLICT]: 'Conflict',
    [HttpStatus.GONE]: 'Gone',
    [HttpStatus.PAYLOAD_TOO_LARGE]: 'Payload Too Large',
    [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'Unsupported Media Type',
    [HttpStatus.UNPROCESSABLE_ENTITY]: 'Unprocessable Entity',
    [HttpStatus.TOO_MANY_REQUESTS]: 'Too Many Requests',
    [HttpStatus.INTERNAL_SERVER_ERROR]: 'Internal Server Error',
    [HttpStatus.NOT_IMPLEMENTED]: 'Not Implemented',
    [HttpStatus.BAD_GATEWAY]: 'Bad Gateway',
    [HttpStatus.SERVICE_UNAVAILABLE]: 'Service Unavailable',
    [HttpStatus.GATEWAY_TIMEOUT]: 'Gateway Timeout',
  };

  return statusTextMap[status] || 'Error';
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


import { HttpException, HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

export function ChargebeeException() {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor,
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      try {
        return await originalMethod.apply(this, args);
      } catch (exception) {

        const transactionName = `${target.constructor.name}.${propertyKey}`;

        Sentry.withScope((scope) => {
          scope.setTransactionName(transactionName);
          Sentry.captureException(exception);
        });
        
        // Preserve business logic errors (HttpException instances)
        if (exception instanceof HttpException) {
          throw exception;
        }
        
        //TODO: We need to create an array map to handle all the different Chargebee API error scenarios
        let error = {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Internal server error',
          error: 'Internal Server Error',
        };

        if (exception.api_error_code === 'payment_processing_failed') {
          error = {
            statusCode: HttpStatus.PAYMENT_REQUIRED,
            message: 'Your card was declined and the payment was unsuccessful.',
            error: 'Payment Failed!',
          };
        }

        if(exception.api_error_code === 'invalid_request') {
          error = {
            statusCode: HttpStatus.BAD_REQUEST,
            message: exception.error_msg || 'Invalid Request',
            error: 'Invalid Request'
          }
        }

        throw error;
      }
    };

    return descriptor;
  };
}

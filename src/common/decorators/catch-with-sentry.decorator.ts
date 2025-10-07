import { HttpException, HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

export function CatchWithSentry(
  transactionName: string,
   { 
      rethrowError = true, 
      httpExceptionMessage = null, 
      httpStatusCode = null 
    }: 
    { 
      rethrowError?: boolean, 
      httpExceptionMessage?: string, 
      httpStatusCode?: HttpStatus 
    } = {},
) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor,
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      try {
        return await originalMethod.apply(this, args);
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName(transactionName)
          .captureException(error);

        if (rethrowError) {
          throw error;
        }

        // If error is already an HttpException, rethrow it as-is
        if (error instanceof HttpException) {
          throw error;
        }

        // Extract the message safely from the error
        const errorMessage =
          httpExceptionMessage ||
          (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
            ? error.message
            : 'An error occurred');
        const statusCode = httpStatusCode || HttpStatus.INTERNAL_SERVER_ERROR;

        throw new HttpException(errorMessage, statusCode);
      }
    };

    return descriptor;
  };
}

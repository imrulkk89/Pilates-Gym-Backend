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

        if (rethrowError) throw error; // Re-throw the error so the caller knows it failed

        if (httpExceptionMessage || httpStatusCode) {  
          // Extract the message safely from the error  
          const errorMessage = 
           (error && typeof error === 'object' && 'message' in error 
              ? error.message 
              : null) || httpExceptionMessage || 'An error occurred';  
          const statusCode = httpStatusCode || HttpStatus.INTERNAL_SERVER_ERROR;  
  
          // Throw an HTTP exception with the extracted message and status code  
          throw new HttpException(errorMessage, statusCode);  
        }
      }
    };

    return descriptor;
  };
}

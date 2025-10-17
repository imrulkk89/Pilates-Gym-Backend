import { HttpException, HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

export function CatchWithSentry(
  transactionName: string,
   { 
      rethrowError = true, 
      rethrowMessage, 
      rethrowStatusCode 
    }: 
    { 
      rethrowError?: boolean, 
      rethrowMessage?: string, 
      rethrowStatusCode?: HttpStatus 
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
        Sentry.withScope((scope) => {
          scope.setTransactionName(transactionName);
          Sentry.captureException(error);
        }); 

        // If error is already an HttpException, rethrow it as-is
        if (rethrowError || error instanceof HttpException) {
          throw error;
        }

        // Extract the message safely from the error
         const errorMessage =  
          rethrowMessage ||  
          (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'  
            ? error.message  
            : typeof error === 'string'  
              ? error  
              : 'An error occurred');
              
        const statusCode = rethrowStatusCode || HttpStatus.INTERNAL_SERVER_ERROR;

        throw new HttpException(errorMessage, statusCode);
      }
    };

    return descriptor;
  };
}

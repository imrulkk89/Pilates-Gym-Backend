import { HttpException, HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

export function CatchWithSentry(
  transactionName: string,
   { 
      rethrowMessage, 
      rethrowStatusCode 
    }: 
    { 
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
        if (error instanceof HttpException) {
          throw error;
        }

        // Extract the message safely from the error
        let errorMessage = typeof error === 'string' ? error : 'An error occurred';
        
        if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
          errorMessage = error.message;
        }
        
        if (rethrowMessage) {
          errorMessage = rethrowMessage;
        }
              
        const statusCode = rethrowStatusCode ?? HttpStatus.INTERNAL_SERVER_ERROR;
        
        throw new HttpException(errorMessage, statusCode);
      }
    };

    return descriptor;
  };
}

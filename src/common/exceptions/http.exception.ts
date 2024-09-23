import { HttpException, HttpStatus } from '@nestjs/common';

// Create a decorator to wrap methods in a try-catch block
export function CatchHttpException(
  httpStatus?: HttpStatus,
  customMessage?: string,
) {
  return function (
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor,
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (...args: any[]) {
      try {
        // Execute the original method
        return await originalMethod.apply(this, args);
      } catch (error) {
        // Catch errors and throw HttpException with a custom message
        const message = customMessage || error.message;
        const statusCode = httpStatus || HttpStatus.INTERNAL_SERVER_ERROR;
        throw new HttpException(message, statusCode);
      }
    };
  };
}

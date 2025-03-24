import * as Sentry from '@sentry/nestjs';

export function CatchWithSentry(
  transactionName: string,
  rethrowError?: boolean,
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

        if (typeof rethrowError === undefined || !!rethrowError) throw error; // Re-throw the error so the caller knows it failed
      }
    };

    return descriptor;
  };
}

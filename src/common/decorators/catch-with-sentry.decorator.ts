import { HttpException, HttpStatus } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

/**
 * Decorator that catches errors, logs them to Sentry, and optionally rethrows.
 *
 * @param transactionName - Name for Sentry transaction tracking
 * @param options - Configuration options
 * @param options.rethrowError - If false, catches error and returns first argument or undefined (useful for best-effort operations). Default: false
 * @param options.rethrowMessage - Custom error message to use when rethrowing
 * @param options.rethrowStatusCode - HTTP status code to use when rethrowing
 *
 * @remarks
 * When rethrowError is false, the decorator logs the error to Sentry and console, then returns:
 * - The first argument if it exists (useful for chain handlers where first arg matches return type)
 * - undefined if no arguments (safe for void methods)
 *
 * **Type Safety Guidelines:**
 * **IMPORTANT**: TypeScript cannot verify at compile time that the first parameter type matches the return type.
 * Runtime warnings will alert you during development if types don't align.
 *
 * - Safe: Chain handlers with signature `execute(context: T): Promise<T>` (first arg matches return type)
 * - Safe: Void methods with signature `method(...args): Promise<void>` (undefined return is acceptable)
 * - Risky: Other signatures where first parameter type ≠ return type (use manual try-catch instead)
 * - Critical operations: Always set rethrowError to true to fail-fast
 *
 * @example
 * ```typescript
 * // Best-effort operation (default: rethrowError = false)
 * @CatchWithSentry('Analytics Error')
 * async trackEvent(context: Context): Promise<Context> {
 *   // On error, returns context to allow chain to continue
 * }
 *
 * // Critical operation (explicit: rethrowError = true)
 * @CatchWithSentry('Database Update Error', { rethrowError: true })
 * async updateDatabase(data: Data): Promise<Result> {
 *   // On error, throws HttpException
 * }
 * ```
 */
export function CatchWithSentry(
  transactionName: string,
  {
    rethrowMessage,
    rethrowStatusCode,
    rethrowError = false,
  }: {
    rethrowMessage?: string;
    rethrowStatusCode?: HttpStatus;
    rethrowError?: boolean;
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

        // If rethrowError is false, log and return first argument or undefined (best-effort)
        // For chain handlers where first arg matches return type, this passes context through
        // For void methods, returning undefined is acceptable
        if (!rethrowError) {
          console.error(
            `[${transactionName}] Error occurred but not rethrowing:`,
            error,
          );

          // Runtime warning when no arguments available (returning undefined)
          if (args.length === 0) {
            console.warn(
              `[${transactionName}] Returning undefined for method with no arguments. ` +
                `Ensure return type is void or allows undefined.`,
            );
          }

          return args.length > 0 ? args[0] : undefined;
        }

        // If error is already an HttpException, rethrow it as-is
        if (error instanceof HttpException) {
          throw error;
        }

        // Extract the message safely from the error
        let errorMessage =
          typeof error === 'string' ? error : 'An error occurred';

        if (
          error &&
          typeof error === 'object' &&
          'message' in error &&
          typeof error.message === 'string'
        ) {
          errorMessage = error.message;
        }

        if (rethrowMessage) {
          errorMessage = rethrowMessage;
        }

        const statusCode =
          rethrowStatusCode ?? HttpStatus.INTERNAL_SERVER_ERROR;

        throw new HttpException(errorMessage, statusCode);
      }
    };

    return descriptor;
  };
}

import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

export interface LogContext {
  [key: string]: any;
}

export interface LogOptions {
  transactionName?: string;
  context?: LogContext;
  level?: 'error' | 'warning' | 'info' | 'debug';
  captureException?: boolean;
  error?: Error | any;
}

@Injectable()
export class LoggerService {
  /**
   * Creates a logger instance for a specific context
   * @param context - The context name (usually the class name)
   */
  createLogger(context: string): Logger {
    return new Logger(context);
  }

  /**
   * Logs an error with both NestJS Logger and Sentry
   * @param logger - NestJS Logger instance
   * @param message - Error message
   * @param options - Logging options
   */
  error(logger: Logger, message: string, options: LogOptions = {}): void {
    const { transactionName, context: logContext, error } = options;

    // Log to NestJS Logger
    if (logContext) {
      logger.error(message, '', JSON.stringify(logContext));
    } else {
      logger.error(message);
    }

    // Log to Sentry
    Sentry.withScope((scope) => {
      if (transactionName) {
        scope.setTransactionName(transactionName);
      }

      if (logContext) {
        scope.setContext('log', logContext);
      }

      if (error) {
        scope.captureException(error);
      } else {
        scope.captureMessage(message, 'error');
      }
    });
  }

  /**
   * Logs a warning with both NestJS Logger and Sentry
   * @param logger - NestJS Logger instance
   * @param message - Warning message
   * @param options - Logging options
   */
  warn(logger: Logger, message: string, options: LogOptions = {}): void {
    const { transactionName, context: logContext } = options;

    // Log to NestJS Logger
    if (logContext) {
      logger.warn(message, JSON.stringify(logContext));
    } else {
      logger.warn(message);
    }

    // Log to Sentry
    Sentry.withScope((scope) => {
      if (transactionName) {
        scope.setTransactionName(transactionName);
      }

      if (logContext) {
        scope.setContext('log', logContext);
      }

      scope.captureMessage(message, 'warning');
    });
  }

  /**
   * Logs an info message with both NestJS Logger and Sentry
   * @param logger - NestJS Logger instance
   * @param message - Info message
   * @param options - Logging options
   */
  log(logger: Logger, message: string, options: LogOptions = {}): void {
    const { transactionName, context: logContext } = options;

    // Log to NestJS Logger
    if (logContext) {
      logger.log(message, JSON.stringify(logContext));
    } else {
      logger.log(message);
    }

    // Log to Sentry (info level)
    Sentry.withScope((scope) => {
      if (transactionName) {
        scope.setTransactionName(transactionName);
      }

      if (logContext) {
        scope.setContext('log', logContext);
      }

      scope.captureMessage(message, 'info');
    });
  }

  /**
   * Logs an exception to both NestJS Logger and Sentry
   * @param logger - NestJS Logger instance
   * @param error - The error/exception to log
   * @param options - Logging options
   */
  exception(
    logger: Logger,
    error: Error | any,
    options: LogOptions = {},
  ): void {
    const { transactionName, context: logContext } = options;

    // Log to NestJS Logger
    const errorMessage = error?.message || 'Unknown error';
    const errorStack = error?.stack || '';
    if (logContext) {
      logger.error(errorMessage, errorStack, JSON.stringify(logContext));
    } else {
      logger.error(errorMessage, errorStack);
    }

    // Log to Sentry
    Sentry.withScope((scope) => {
      if (transactionName) {
        scope.setTransactionName(transactionName);
      }

      if (logContext) {
        scope.setContext('log', logContext);
      }

      Sentry.captureException(error);
    });
  }
}

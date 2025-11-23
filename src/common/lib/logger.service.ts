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

    this.logToNestJS(logger, 'error', message, logContext, error?.stack || '');

    this.logToSentry(transactionName, logContext, () => {
      if (error) {
        Sentry.captureException(error);
      } else {
        Sentry.captureMessage(message, 'error');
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

    this.logToNestJS(logger, 'warn', message, logContext);
    this.logToSentry(transactionName, logContext, () => {
      Sentry.captureMessage(message, 'warning');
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

    this.logToNestJS(logger, 'log', message, logContext);
    this.logToSentry(transactionName, logContext, () => {
      Sentry.captureMessage(message, 'info');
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
    const errorMessage = error?.message || 'Unknown error';
    const errorStack = error?.stack || '';

    this.logToNestJS(logger, 'error', errorMessage, logContext, errorStack);
    this.logToSentry(transactionName, logContext, () => {
      Sentry.captureException(error);
    });
  }

  /**
   * Helper method to log to NestJS Logger with optional context
   * @param logger - NestJS Logger instance
   * @param level - Log level ('error', 'warn', 'log')
   * @param message - Log message
   * @param logContext - Optional context object
   * @param stack - Optional stack trace (for errors)
   */
  private logToNestJS(
    logger: Logger,
    level: 'error' | 'warn' | 'log',
    message: string,
    logContext?: LogContext,
    stack?: string,
  ): void {
    const contextString = logContext ? JSON.stringify(logContext) : undefined;

    if (level === 'error') {
      if (stack) {
        logger.error(message, stack, contextString);
      } else if (contextString) {
        logger.error(message, '', contextString);
      } else {
        logger.error(message);
      }
    } else if (level === 'warn') {
      if (contextString) {
        logger.warn(message, contextString);
      } else {
        logger.warn(message);
      }
    } else {
      // log level
      if (contextString) {
        logger.log(message, contextString);
      } else {
        logger.log(message);
      }
    }
  }

  /**
   * Helper method to configure Sentry scope and execute capture action
   * @param transactionName - Optional transaction name
   * @param logContext - Optional context object
   * @param captureAction - Function to execute for capturing (e.g., captureMessage, captureException)
   */
  private logToSentry(
    transactionName?: string,
    logContext?: LogContext,
    captureAction?: () => void,
  ): void {
    Sentry.withScope((scope) => {
      if (transactionName) {
        scope.setTransactionName(transactionName);
      }

      if (logContext) {
        scope.setContext('log', logContext);
      }

      if (captureAction) {
        captureAction();
      }
    });
  }
}

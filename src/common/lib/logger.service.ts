import { Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

export interface LogContext {
  [key: string]: any;
}

export interface LogOptions {
  transactionName?: string;
  context?: LogContext;
  extras?: Record<string, any>;
  level?: 'error' | 'warning' | 'info' | 'debug';
  captureException?: boolean;
  error?: Error | any;
}

@Injectable()
export class LoggerService {
  /**
   * Logs an error with both NestJS Logger and Sentry
   * @param logger - NestJS Logger instance
   * @param message - Error message
   * @param options - Logging options
   */
  error(logger: Logger, message: string, options: LogOptions = {}): void {
    const { transactionName, context: logContext, extras, error } = options;

    this.logToNestJS(logger, 'error', message, logContext, error?.stack || '');

    this.logToSentry(transactionName, logContext, extras, () => {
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
    const { transactionName, context: logContext, extras } = options;

    this.logToNestJS(logger, 'warn', message, logContext);
    this.logToSentry(transactionName, logContext, extras, () => {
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
    const { transactionName, context: logContext, extras } = options;

    this.logToNestJS(logger, 'log', message, logContext);
    this.logToSentry(transactionName, logContext, extras, () => {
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
    const { transactionName, context: logContext, extras } = options;
    const errorMessage = error?.message || 'Unknown error';
    const errorStack = error?.stack || '';
    const effectiveTransactionName = transactionName || errorMessage;

    this.logToNestJS(logger, 'error', errorMessage, logContext, errorStack);
    this.logToSentry(effectiveTransactionName, logContext, extras, () => {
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
    extras?: Record<string, any>,
    captureAction?: () => void,
  ): void {
    Sentry.withScope((scope) => {
      if (transactionName) scope.setTransactionName(transactionName);
      if (logContext) scope.setContext('log', logContext);
      if (extras) scope.setExtras(extras);
      if (captureAction) captureAction();
    });
  }
}

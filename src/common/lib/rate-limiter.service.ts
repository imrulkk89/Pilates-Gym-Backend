import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import Bottleneck from 'bottleneck';
import { LoggerService } from './logger.service';
import { notifyDeveloperEmail } from '../constants/email';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';

export interface RateLimiterConfig {
  /**
   * Maximum number of requests allowed in the time window
   */
  maxRequests: number;
  /**
   * Time window in milliseconds (e.g., 60000 for 1 minute)
   */
  windowMs: number;
  /**
   * Maximum number of concurrent requests
   * @default 10
   */
  maxConcurrent?: number;
}

export interface HandleRateLimitErrorOptions {
  /**
   * The API endpoint
   */
  endpoint: string;
  /**
   * The HTTP method
   */
  method: string;
  /**
   * The full URL
   */
  url: string;
  /**
   * Whether this is a client-side rate limit (true) or API rate limit (false)
   * - Client-side (true): The app's rate limiter (Bottleneck) proactively blocked the request 
   *   before sending it to the external API to avoid hitting the API's rate limit.
   * - API (false): The external API returned a 429 error after receiving the request, 
   *   indicating the API's rate limit was exceeded.
   * @default false
   */
  isClientSide?: boolean;
  /**
   * Optional retry-after value from API response
   */
  retryAfterSeconds?: number | null;
  /**
   * Optional response data from API
   */
  responseData?: any;
  /**
   * Optional service logger instance
   */
  logger?: Logger;
}

interface LimiterCacheEntry {
  limiter: Bottleneck;
  config: RateLimiterConfig;
}

/**
 * Service for rate limiting API requests using Bottleneck.
 * Provides a centralized way to manage rate limits across different services.
 *
 * @example
 * ```typescript
 * // In your service
 * constructor(private readonly rateLimiterService: RateLimiterService) {}
 *
 * async makeRequest() {
 *   const limiter = this.rateLimiterService.getLimiter('verkada', {
 *     maxRequests: 300,
 *     windowMs: 60 * 1000, // 1 minute
 *   });
 *
 *   return await limiter.schedule(() => this.httpService.request(...));
 * }
 * ```
 */
@Injectable()
export class RateLimiterService {
  private readonly logger = new Logger(RateLimiterService.name);
  private limiters: Map<string, LimiterCacheEntry> = new Map();

  constructor(
    private readonly loggerService: LoggerService,
    private readonly socketlabsService: SocketlabsService,
  ) {}

  /**
   * Compare two rate limiter configs for equality
   */
  private configEquals(
    config1: RateLimiterConfig,
    config2: RateLimiterConfig,
  ): boolean {
    return (
      config1.maxRequests === config2.maxRequests &&
      config1.windowMs === config2.windowMs &&
      (config1.maxConcurrent || 10) === (config2.maxConcurrent || 10)
    );
  }

  /**
   * Get or create a rate limiter for a specific service
   * @param serviceName - Unique identifier for the service (e.g., 'verkada', 'kisi', 'chargebee')
   * @param config - Rate limiter configuration
   * @returns A Bottleneck instance configured for the service
   */
  getLimiter(serviceName: string, config: RateLimiterConfig): Bottleneck {
    const cached = this.limiters.get(serviceName);

    // If limiter exists, validate config matches
    if (cached) {
      if (!this.configEquals(cached.config, config)) {
        const warningMessage = `Rate limiter for '${serviceName}' already exists with different configuration. Using cached limiter with config: ${JSON.stringify(cached.config)}. Requested config: ${JSON.stringify(config)}.`;
        
        this.loggerService.warn(this.logger, warningMessage, {
          transactionName: 'RateLimiter - Config Mismatch',
          context: {
            serviceName,
            cachedConfig: cached.config,
            requestedConfig: config,
            message: 'Rate limiter configuration mismatch detected. Using existing limiter. Ensure consistent configuration across service initialization.',
          },
        });
        
        return cached.limiter;
      }
      return cached.limiter;
    }

    // Create new limiter with configuration
    // Set maxQueue to 0 to prevent queuing - jobs will be dropped if reservoir is empty
    const limiter = new Bottleneck({
      reservoir: config.maxRequests,
      reservoirRefreshAmount: config.maxRequests,
      reservoirRefreshInterval: config.windowMs,
      maxConcurrent: config.maxConcurrent || 10,
      maxQueue: 0, // Don't queue jobs - drop them immediately if reservoir is empty
      rejectOnDrop: true, // Reject with error when job is dropped
    });

    this.limiters.set(serviceName, { limiter, config });
    return limiter;
  }

  /**
   * Schedule a job with immediate rejection if rate limit is exceeded
   * Checks the reservoir before scheduling and throws immediately if empty
   * @param serviceName - The service name to look up the config
   * @param limiter - The Bottleneck limiter instance
   * @param job - The job function to execute
   * @returns Promise that resolves to the job result or rejects immediately if rate limit exceeded
   */
  async scheduleWithImmediateReject<T>(
    serviceName: string,
    limiter: Bottleneck,
    job: () => Promise<T>,
  ): Promise<T> {
    // Check current reservoir before scheduling
    const currentReservoir = await limiter.currentReservoir();
    
    if (currentReservoir <= 0) {
      // Get windowMs from cached config
      const cached = this.limiters.get(serviceName);
      const windowMs = cached?.config?.windowMs || 60 * 1000; // Default to 1 minute if not found
      
      // Calculate wait time in minutes
      const waitMinutes = (windowMs / (60 * 1000)).toFixed(1);
      const waitTimeText = 
        parseFloat(waitMinutes) < 1 
          ? `${(windowMs / 1000).toFixed(0)} seconds`
          : `${waitMinutes} ${parseFloat(waitMinutes) === 1 ? 'minute' : 'minutes'}`;
      
      const error = new Error(
        `Rate limit exceeded. Please wait ${waitTimeText} before retrying.`,
      ) as any;
      error.status = 429;
      error.statusCode = 429;
      throw error;
    }

    try {
      // Schedule the job - it will be executed if reservoir has capacity
      // With maxQueue: 0 and rejectOnDrop: true, this will reject immediately if dropped
      return await limiter.schedule(job);
    } catch (error: any) {
      // If job was dropped due to rate limit, throw a proper 429 error
      if (error.message?.includes('dropped') || error.message?.includes('queue')) {
        const rateLimitError = new Error(
          `Rate limit exceeded. Request was dropped due to rate limiting.`,
        ) as any;
        rateLimitError.status = 429;
        rateLimitError.statusCode = 429;
        throw rateLimitError;
      }
      // Re-throw other errors
      throw error;
    }
  }

  /**
   * Handles rate limit errors (429) consistently for both API and client-side rate limiting
   * @param serviceName - The service name (e.g., 'verkada', 'kisi')
   * @param error - The rate limit error
   * @param options - Options containing endpoint, method, url, and optional parameters
   */
  async handleRateLimitError(
    serviceName: string,
    error: any,
    options: HandleRateLimitErrorOptions,
  ): Promise<void> {
    const {
      endpoint,
      method,
      url,
      isClientSide = false,
      retryAfterSeconds,
      responseData,
      logger,
    } = options;

    const errorSource = isClientSide ? 'Client-Side' : 'API';
    const transactionName = isClientSide
      ? `${serviceName} - Rate Limit Error (429) - Client Side`
      : `${serviceName} - Rate Limit Error (429)`;

    const rateLimitError = new Error(
      `${serviceName} ${errorSource} Rate Limit Exceeded (429). Endpoint: ${method} ${endpoint}${retryAfterSeconds ? `, Retry-After: ${retryAfterSeconds}` : ''}`,
    );

    const serviceLogger = logger || this.logger;
    this.loggerService.exception(serviceLogger, rateLimitError, {
      transactionName,
      context: {
        serviceName,
        endpoint,
        method,
        url,
        retryAfterSeconds,
        responseData,
        statusCode: 429,
        message: isClientSide
          ? `Client-side rate limit exceeded. Rate limiter prevented request to avoid hitting ${serviceName} API limit.`
          : `${serviceName} API rate limit exceeded. Consider requesting a higher limit from ${serviceName}.`,
        rateLimitMessage: error?.message,
      },
    });

    // Notify developers when 429 errors occur - email the team/dev to contact the API provider for a higher rate limit
    // If this error appears in Sentry, it indicates we need to request an increase from the API provider.
    try {
      await this.socketlabsService.notifyDeveloperEmail('developer@prontopilates.com', {
        subject: `${serviceName} Rate Limit Exceeded (429) - Action Required`,
        mergeData: {
          serviceName,
          errorSource,
          errorMessage: error?.message || 'Rate limit exceeded',
          endpoint,
          method,
          url,
          retryAfterSeconds: retryAfterSeconds || 'not provided',
          responseData: responseData ? JSON.stringify(responseData) : 'none',
          message: isClientSide
            ? `Client-side rate limit exceeded for ${serviceName}. The rate limiter prevented a request to avoid hitting the API limit.`
            : `${serviceName} API returned 429 rate limit error. Consider requesting a higher limit from ${serviceName}.`,
          timestamp: new Date().toISOString(),
        },
        templateId: notifyDeveloperEmail.templateId.US, // Use US template as default
      });
    } catch (emailError) {
      // Log email failure but don't throw - we still want to throw the rate limit error
      this.loggerService.exception(this.logger, emailError as Error, {
        transactionName: 'RateLimiter - Developer Email Notification Failed',
        context: {
          serviceName,
          originalError: error?.message,
        },
      });
    }

    // Use HttpException to preserve status code
    const fullError = new HttpException(
      {
        message: `${serviceName} ${errorSource} Rate Limit Exceeded. ${method} ${endpoint}${isClientSide ? ` - ${error?.message}` : ' returned 429'}`,
        error: 'Too Many Requests',
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        original: error,
        ...(responseData && { responseData }),
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );

    // Preserve original error for logging
    (fullError as any).original = error;
    if (!isClientSide && error?.response?.data) {
      (fullError as any).data = error.response.data;
    }

    throw fullError;
  }
}


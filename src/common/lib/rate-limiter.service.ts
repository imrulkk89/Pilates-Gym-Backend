import { Injectable, Logger } from '@nestjs/common';
import Bottleneck from 'bottleneck';
import { LoggerService } from './logger.service';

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

  constructor(private readonly loggerService: LoggerService) {}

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
    const limiter = new Bottleneck({
      reservoir: config.maxRequests,
      reservoirRefreshAmount: config.maxRequests,
      reservoirRefreshInterval: config.windowMs,
      maxConcurrent: config.maxConcurrent || 10,
    });

    this.limiters.set(serviceName, { limiter, config });
    return limiter;
  }
}


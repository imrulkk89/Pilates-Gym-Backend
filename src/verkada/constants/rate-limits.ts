/**
 * Verkada API rate limiting configuration
 * 
 * Verkada's API has a rate limit of 300 requests per minute.
 * These constants can be overridden via environment variables for testing or if limits change.
 */
export const VERKADA_RATE_LIMITS = {
  /**
   * Maximum number of requests allowed per time window
   * Default: 300 (Verkada's API limit)
   * Can be overridden via VERKADA_RATE_LIMIT_MAX_REQUESTS environment variable
   */
  MAX_REQUESTS: 300,

  /**
   * Time window in milliseconds
   * Default: 60000 (1 minute)
   * Can be overridden via VERKADA_RATE_LIMIT_WINDOW_MS environment variable
   */
  WINDOW_MS: 60 * 1000, // 1 minute

  /**
   * Maximum number of concurrent requests
   * Default: 10
   * Can be overridden via VERKADA_RATE_LIMIT_MAX_CONCURRENT environment variable
   */
  MAX_CONCURRENT: 10,
} as const;


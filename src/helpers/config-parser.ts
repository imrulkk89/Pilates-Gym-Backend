/**
 * Utility functions for parsing configuration values with fallback defaults.
 */

/**
 * Parses a configuration value as an integer, returning the default if the value
 * is missing, empty, or cannot be parsed to a valid number.
 *
 * @param value - The configuration value to parse (can be string, undefined, or null)
 * @param defaultValue - The default value to return if parsing fails
 * @returns The parsed integer or the default value
 *
 * @example
 * ```typescript
 * const maxRequests = parseConfigInt(
 *   configService.get('VERKADA_RATE_LIMIT_MAX_REQUESTS'),
 *   300
 * );
 * ```
 */
export function parseConfigInt(
  value: string | undefined | null,
  defaultValue: number,
): number {
  if (!value) return defaultValue;
  const parsed = parseInt(value, 10);
  return Number.isNaN(parsed) ? defaultValue : parsed;
}


import { addMinutes, startOfDay, endOfDay } from 'date-fns';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';

/**
 * Interface for today's date range in UTC
 */
export interface TodayDateRangeUtc {
  /** Start of today in UTC */
  todayStartUtc: Date;
  /** End of today in UTC */
  todayEndUtc: Date;
  /** Current time in UTC */
  nowUtc: Date;
}

/**
 * Gets today's date range (start and end of day) in UTC for a given timezone.
 * Useful for querying bookings stored in UTC that need to be compared against
 * a specific timezone's "today".
 *
 * @param timezone - The timezone string (e.g., 'America/New_York')
 * @returns Object containing todayStartUtc, todayEndUtc, and nowUtc
 */
export function getTodayDateRangeInUtc(
  timezone: string,
): TodayDateRangeUtc {
  // Get current time in studio timezone
  const nowZoned = toZonedTime(new Date(), timezone);
  const todayStartZoned = startOfDay(nowZoned);
  const todayEndZoned = endOfDay(nowZoned);

  // Convert to UTC for database query (bookings are stored in UTC)
  const todayStartUtc = fromZonedTime(todayStartZoned, timezone);
  const todayEndUtc = fromZonedTime(todayEndZoned, timezone);
  const nowUtc = fromZonedTime(nowZoned, timezone);

  return {
    todayStartUtc,
    todayEndUtc,
    nowUtc,
  };
}

/**
 * Gets the date 15 minutes from now in UTC for a given timezone.
 * Useful for checking if bookings are within the unlock window.
 *
 * @param timezone - The timezone string (e.g., 'America/New_York')
 * @returns Date 15 minutes from now in UTC
 */
export function getFifteenMinutesFromNowInUtc(timezone: string): Date {
  // Get current time in studio timezone
  const nowZoned = toZonedTime(new Date(), timezone);
  const fifteenMinutesFromNowZoned = addMinutes(nowZoned, 15);

  // Convert to UTC
  return fromZonedTime(fifteenMinutesFromNowZoned, timezone);
}


import { startOfDay, addDays, differenceInHours, addHours, endOfDay, addMinutes } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';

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

export const toTimestampInSeconds = (date: Date): number =>
  date.getTime() / 1000;

export const fromTimestampInSeconds = (timestamp: number): Date =>
  new Date(timestamp * 1000);

export const getNearestStartOfDay = (date: Date): Date => {
  const startOfCurrentDay = startOfDay(date);
  const startOfNextDay = startOfDay(addDays(date, 1));

  return differenceInHours(date, startOfCurrentDay) < 12
    ? startOfCurrentDay
    : startOfNextDay;
};

// Return next billing date to 1:00 AM of the day
export const getAdjustedNbd = (nextBillingDate: Date, timezone: string) => {
  const nbdStudioTimezone = toZonedTime(nextBillingDate, timezone);

  return fromZonedTime(
    addHours(getNearestStartOfDay(nbdStudioTimezone), 1),
    timezone,
  );
};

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
 * Gets the date a specified number of minutes from now in UTC for a given timezone.
 * Useful for checking if bookings are within the unlock window.
 *
 * @param timezone - The timezone string (e.g., 'America/New_York')
 * @param minutes - The number of minutes to add to the current time
 * @returns Date that many minutes from now in UTC
 */
export function getMinutesFromNowInUtc(timezone: string, minutes: number): Date {
  // Get current time in studio timezone
  const nowZoned = toZonedTime(new Date(), timezone);
  const minutesFromNowZoned = addMinutes(nowZoned, minutes);

  // Convert to UTC
  return fromZonedTime(minutesFromNowZoned, timezone);
}


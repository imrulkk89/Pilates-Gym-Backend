import {
  startOfDay,
  addDays,
  differenceInHours,
  addHours,
  endOfDay,
  addMinutes,
} from 'date-fns';
import { fromZonedTime, toZonedTime, getTimezoneOffset } from 'date-fns-tz';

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
export function getTodayDateRangeInUtc(timezone: string): TodayDateRangeUtc {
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
export function getMinutesFromNowInUtc(
  timezone: string,
  minutes: number,
): Date {
  // Get current time in studio timezone
  const nowZoned = toZonedTime(new Date(), timezone);
  const minutesFromNowZoned = addMinutes(nowZoned, minutes);

  // Convert to UTC
  return fromZonedTime(minutesFromNowZoned, timezone);
}

/**
 * Determines if a specific date needs adjustment when timezone changes.
 * Checks if the UTC offset differs between the old and new timezones at the specific date.
 *
 * @param oldTimezone - The original timezone (e.g., 'America/New_York')
 * @param newTimezone - The new timezone (e.g., 'America/Chicago')
 * @param date - The date to check (UTC Date object or null)
 * @returns true if the date needs adjustment (offsets differ), false otherwise
 */
export function needsTimezoneAdjustment(
  oldTimezone: string,
  newTimezone: string,
  date: Date | null,
): boolean {
  // If timezones are identical, no adjustment needed
  if (oldTimezone === newTimezone) {
    return false;
  }

  // If date is null, no adjustment needed
  if (!date) {
    return false;
  }

  // Compare UTC offsets at the specific date to account for DST
  const oldOffset = getTimezoneOffset(oldTimezone, date);
  const newOffset = getTimezoneOffset(newTimezone, date);

  // Return true if offsets differ
  return oldOffset !== newOffset;
}

/**
 * Converts a UTC date to preserve its local time representation in a new timezone.
 * This is useful when changing timezones but wanting to keep the same local time.
 *
 * @param utcDate - The UTC date to convert
 * @param oldTimezone - The original timezone (e.g., 'America/New_York')
 * @param newTimezone - The new timezone (e.g., 'America/Chicago')
 * @returns A new Date object (UTC timestamp) that represents the same local time in the new timezone
 */
export function convertDateToNewTimezone(
  utcDate: Date,
  oldTimezone: string,
  newTimezone: string,
): Date {
  // Convert UTC date to local time in old timezone
  const localTime = toZonedTime(utcDate, oldTimezone);

  // Convert that local time to UTC using new timezone
  return fromZonedTime(localTime, newTimezone);
}

/**
 * Normalizes a date-only value (stored as DateTime in DB) to noon (12:00) UTC.
 * This prevents timezone shifting issues when the date is converted to the user's local timezone.
 * 
 * When a date-only value is stored in the database, Prisma returns it as a DateTime with 00:00 UTC.
 * When this is converted to a user's timezone (especially west of GMT), it can shift to the previous day.
 * By setting the time to noon, we ensure the date remains correct regardless of timezone offset.
 *
 * @param date - The date to normalize (can be Date, null, or undefined)
 * @returns A new Date object with time set to 12:00:00 UTC, or null/undefined if input was null/undefined
 */
export function normalizeDateOnlyToNoon(
  date: Date | null | undefined,
): Date | null | undefined {
  if (!date) {
    return date;
  }

  // Create a new Date object to avoid mutating the original
  const normalized = new Date(date);
  
  // Set time to noon (12:00:00) UTC
  normalized.setUTCHours(12, 0, 0, 0);
  
  return normalized;
}


import { startOfDay, addDays, differenceInHours, addHours } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';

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

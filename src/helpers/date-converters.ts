import { startOfDay, addDays, differenceInHours } from 'date-fns';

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

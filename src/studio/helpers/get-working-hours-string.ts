import { OpeningHours, WeekDay } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';

export function getHoursString(openingHours: OpeningHours) {
  let hours = '';
  try {
    const weekdaysInfo = openingHours?.info as Array<{
      week_day: WeekDay;
      is_open: boolean;
      start_time: string;
      end_time: string;
    }>;
    if (weekdaysInfo?.length && weekdaysInfo?.length > 0) {
      const open = weekdaysInfo[0].start_time;
      const close = weekdaysInfo[weekdaysInfo.length - 1].end_time;
      hours = `Everyday, ${open} - ${close}`;
    }
  } catch (e) {
    // ignore
    Sentry.captureException(e);
  }
  return hours;
}

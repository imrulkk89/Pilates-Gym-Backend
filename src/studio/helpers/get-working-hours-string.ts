import { OpeningHours, WeekDay } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';

// Types for better readability
type DayInfo = {
  week_day: WeekDay;
  is_open: boolean;
  start_time: string;
  end_time: string;
};

type DayGroup = {
  days: WeekDay[];
  hours: string;
};

// Day configuration
const DAY_NAMES: Record<WeekDay, string> = {
  SUNDAY: 'Sunday',
  MONDAY: 'Monday',
  TUESDAY: 'Tuesday',
  WEDNESDAY: 'Wednesday',
  THURSDAY: 'Thursday',
  FRIDAY: 'Friday',
  SATURDAY: 'Saturday',
};

const DAY_ORDER: Record<WeekDay, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6,
};

// Simple helper functions
const getDayName = (day: WeekDay): string => DAY_NAMES[day];
const getDayOrder = (day: WeekDay): number => DAY_ORDER[day];
const formatHours = (start: string, end: string): string => `${start} - ${end}`;
const hasSameHours = (day1: DayInfo, day2: DayInfo): boolean =>
  day1.start_time === day2.start_time && day1.end_time === day2.end_time;

// Helper to navigate circular week order
const ORDER_TO_DAY: WeekDay[] = [
  WeekDay.SUNDAY,
  WeekDay.MONDAY,
  WeekDay.TUESDAY,
  WeekDay.WEDNESDAY,
  WeekDay.THURSDAY,
  WeekDay.FRIDAY,
  WeekDay.SATURDAY,
];
const prevDay = (day: WeekDay): WeekDay =>
  ORDER_TO_DAY[(getDayOrder(day) + 6) % 7];
const nextDay = (day: WeekDay): WeekDay =>
  ORDER_TO_DAY[(getDayOrder(day) + 1) % 7];

// Check if two days are consecutive (handles Saturday->Sunday wrap-around)
function areConsecutive(day1: WeekDay, day2: WeekDay): boolean {
  const diff = getDayOrder(day2) - getDayOrder(day1);
  return diff === 1 || diff === -6; // -6 handles Saturday(6) -> Sunday(0)
}

// Format a group of days into a readable string (e.g., "Monday-Friday" or "Saturday-Sunday")
function formatDayRange(days: WeekDay[]): string {
  if (days.length === 1) {
    return getDayName(days[0]);
  }

  // Find contiguous run start/end on a circular week
  const dayOrders = new Set(days.map(getDayOrder));
  const start = days.find((d) => !dayOrders.has(getDayOrder(prevDay(d))));
  const end = days.find((d) => !dayOrders.has(getDayOrder(nextDay(d))));

  // Fallback to previous behavior if something unexpected happens
  if (!start || !end) {
    const sorted = [...days].sort((a, b) => getDayOrder(a) - getDayOrder(b));
    return `${getDayName(sorted[0])}-${getDayName(sorted[sorted.length - 1])}`;
  }

  // Preserve nice ordering for exactly the weekend pair
  if (
    days.length === 2 &&
    start === WeekDay.SATURDAY &&
    end === WeekDay.SUNDAY
  ) {
    return 'Saturday-Sunday';
  }

  return `${getDayName(start)}-${getDayName(end)}`;
}

// Get the sort order for a group (handles Saturday-Sunday special case)
function getGroupSortOrder(days: WeekDay[]): number {
  const orders = days.map(getDayOrder);
  const hasSaturday = orders.includes(6);
  const hasSunday = orders.includes(0);

  // Saturday-Sunday groups should sort by Saturday's position
  if (hasSaturday && hasSunday) {
    return 6;
  }

  return Math.min(...orders);
}

// Build groups of consecutive days with the same hours
function buildDayGroups(openDays: DayInfo[]): DayGroup[] {
  const groups: DayGroup[] = [];
  const processed = new Set<number>();

  for (let i = 0; i < openDays.length; i++) {
    if (processed.has(i)) continue;

    const current = openDays[i];
    const groupDays = [current.week_day];
    const hours = formatHours(current.start_time, current.end_time);
    processed.add(i);

    // Try to expand this group with consecutive days that have the same hours
    let expanded = true;
    while (expanded) {
      expanded = false;

      for (let j = 0; j < openDays.length; j++) {
        if (processed.has(j)) continue;

        const candidate = openDays[j];

        // Check if candidate has same hours and is consecutive to any day in group
        if (hasSameHours(current, candidate)) {
          const isConsecutive = groupDays.some(
            (groupDay) =>
              areConsecutive(groupDay, candidate.week_day) ||
              areConsecutive(candidate.week_day, groupDay),
          );

          if (isConsecutive) {
            groupDays.push(candidate.week_day);
            processed.add(j);
            expanded = true;
          }
        }
      }
    }

    groups.push({ days: groupDays, hours });
  }

  // Sort groups by their starting day
  return groups.sort(
    (a, b) => getGroupSortOrder(a.days) - getGroupSortOrder(b.days),
  );
}

export function getHoursStrings(openingHours: OpeningHours): string[] {
  try {
    const weekdaysInfo = JSON.parse(openingHours?.info as string) as
      | DayInfo[]
      | null;

    // Handle empty or null data
    if (!weekdaysInfo?.length) {
      return [];
    }

    // Get only open days, sorted by day of week
    const openDays = weekdaysInfo
      .filter((day) => day.is_open)
      .sort((a, b) => getDayOrder(a.week_day) - getDayOrder(b.week_day));

    // Handle all closed
    if (openDays.length === 0) {
      return ['Closed'];
    }

    // Special case: all 7 days with same hours = "Everyday"
    const allSameHours = openDays.every((day) =>
      hasSameHours(day, openDays[0]),
    );

    if (allSameHours && openDays.length === 7) {
      return [
        `Everyday, ${formatHours(openDays[0].start_time, openDays[0].end_time)}`,
      ];
    }

    // Build and format groups
    const groups = buildDayGroups(openDays);
    return groups.map(
      (group) => `${formatDayRange(group.days)}: ${group.hours}`,
    );
  } catch (e) {
    Sentry.captureException(e);
    return [];
  }
}

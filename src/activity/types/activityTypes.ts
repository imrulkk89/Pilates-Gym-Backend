import { UNLOCK_WINDOW_MINUTES_BEFORE_START } from 'src/door-access/helpers/door-access.constants';
import { DoorUnlockStatusResponseType } from 'src/door-access/types/door-unlock-status-response-type.enum';
import { StreakResponseDto } from 'src/streak/dto/streak-response.dto';

export enum ActivityType {
  LOCK_UNLOCK_SUCCESS = 'lock.unlock.success',
  LOCK_UNLOCK_FAILURE = 'lock.unlock.failed',
  BOOKING_CREATED = 'booking.created',
  BOOKING_ATTENDED = 'booking.attended',
  BOOKING_CANCELLED = 'booking.cancelled',
  VERKADA_DOOR_ACCESS_SUCCESS = 'verkada.lock.unlock.success',
  VERKADA_DOOR_ACCESS_FAILURE = 'verkada.lock.unlock.failed',
}

export const ActivityTypes = {
  [ActivityType.LOCK_UNLOCK_SUCCESS]: 'Kisi Unlock Successful',
  [ActivityType.LOCK_UNLOCK_FAILURE]: 'Kisi Unlock Failed',
  [ActivityType.VERKADA_DOOR_ACCESS_SUCCESS]: 'Verkada Check-In Successful',
  [ActivityType.VERKADA_DOOR_ACCESS_FAILURE]: 'Verkada Check-In Failed',
  [ActivityType.BOOKING_CREATED]: 'Booked',
  [ActivityType.BOOKING_ATTENDED]: 'Booked & Attended',
  [ActivityType.BOOKING_CANCELLED]: 'Booking Cancelled',
};

/**
 * Event labels for activity tracking `event_data.event_label` field.
 * @example
 * {
 *   event_data: {
 *     event_label: 'Outside 15min Window'
 *   }
 * }
 * Used in Admin UI for member activity tab.
 */
export const ActivityEventNames = {
  [DoorUnlockStatusResponseType.early_check_in]: `Outside ${UNLOCK_WINDOW_MINUTES_BEFORE_START}min Window`,
  [DoorUnlockStatusResponseType.wrong_studio]: 'Wrong Studio',
  [DoorUnlockStatusResponseType.no_booking_today]: 'No Booking Today',
  [DoorUnlockStatusResponseType.not_at_studio]: 'Outside geo radius',
};

export type UserActivityMetricsClassTypeCount = {
  class_type_name: string;
  count: number;
};

export type UserActivityMetricsFavoriteClassTime = {
  class_type_name: string;
  count: number;
  class_time_start?: string;
};

export type UserActivityMetrics = {
  attended_classes_this_month: number;
  total_attended_classes: number;
  total_pilates_time: number;
  class_type_counts: UserActivityMetricsClassTypeCount[];
  favorite_class_time: UserActivityMetricsFavoriteClassTime | null;
  max_class_type_count: number;
  show_whole_screen: boolean;
  show_did_you_know: boolean;
  show_favorite_time: boolean;
};

export type UserActivityMetricsWithStreak = UserActivityMetrics & {
  streak: StreakResponseDto;
};

export type AttendedClassBreakdownRow = {
  class_type_name: string;
  class_count: number;
  favorite_start_time: string | null;
  favorite_time_count: number | null;
};

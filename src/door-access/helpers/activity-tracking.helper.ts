import { PrismaService } from 'src/prisma/prisma.service';
import { ActivityService } from 'src/activity/activity.service';
import {
  ActivityType,
  ActivityTypes,
  ActivityEventNames,
} from 'src/activity/types/activityTypes';
import { DoorAccessProviderType } from '@prisma/client';
import { UnlockDoorParams } from '../types/unlock-door-params.interface';
import { mapProviderToActivityType } from './activity-type-mapper.helper';
import { getTodayDateRangeInUtc } from 'src/helpers/date-converters';
import { AnalyticsService } from 'src/segment/analytics.service';
import { DoorAccessCommonMetrics } from 'src/segment/common/metrics';
import { UnlockDoorResponseWithHttpStatus } from '../types/unlock-door-response.interface';
import { DoorUnlockStatusResponseType } from '../types/door-unlock-status-response-type.enum';

/**
 * Result of recording booking attended activity
 */
export interface RecordBookingAttendedResult {
  /** Whether this is an error case (no provider, Kisi provider, no bookings, no BOOKING_CREATED activity) */
  isError: boolean;
  /** Whether this is the first time check-in (false if already checked in, only meaningful when isError is false) */
  isFirstCheckin: boolean;
}

/**
 * Helper class for tracking door unlock activities.
 * Handles recording booking attended activities before unlock to ensure they're tracked even if unlock fails.
 * Also tracks Segment events for analytics.
 */
export class ActivityTrackingHelper {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly activityService: ActivityService,
    private readonly analyticsService: AnalyticsService,
  ) {
    // Constructor with dependencies
  }

  /**
   * Builds an activity object for door unlock events
   * @param user - User object
   * @param activityTypeEnum - ActivityType enum value
   * @param providerName - Door access provider name
   * @param params - Unlock door parameters
   * @param studio - Studio object
   * @param options - Optional parameters
   * @param options.status - Activity status (default: 'success')
   * @param options.accessControlType - Access control type (for Verkada, optional)
   * @param options.eventLabel - Event label for event_data (optional)
   * @param options.now - Current timestamp in UTC (default: current UTC time)
   * @returns Activity object
   */
  buildActivityObject(
    user: any,
    activityTypeEnum: ActivityType,
    providerName: string,
    params: UnlockDoorParams,
    studio: any,
    options: {
      status?: string;
      accessControlType?: string | null;
      eventLabel?: string | null;
      now: Date;
    },
  ): any {
    const {
      status = 'success',
      accessControlType = null,
      eventLabel = null,
      now,
    } = options;
    const { userId, studioId, doorId } = params;
    return {
      user_id: user.id,
      // type: ActivityType enum value (e.g., 'verkada.lock.unlock.success', 'lock.unlock.failed')
      type: activityTypeEnum,
      status: status,
      // event_name: Human-readable event name (e.g., 'Verkada Unlock Successful', 'Kisi Unlock Failed')
      event_name: ActivityTypes[activityTypeEnum],
      created_at: now,
      // event_id: Unique identifier (e.g., 'VERKADA-user123-door456-1234567890123')
      event_id: `${providerName}-${userId}-${doorId}-${now.getTime()}`,
      event_data: {
        door_id: doorId,
        studio_id: studioId,
        studio: studio.name,
        provider: providerName,
        accessControlType: accessControlType,
        event_label: eventLabel,
      },
    };
  }

  /**
   * Records BOOKING_ATTENDED activity before unlock request (only for booking-based access).
   * This ensures booking attendance is recorded even if unlock fails.
   * Also handles referral credits atomically to prevent race conditions.
   *
   * Note: All validations have already been performed in the service layer.
   * This helper follows the Kisi workflow pattern: updates BOOKING_CREATED to BOOKING_ATTENDED.
   *
   * Logic:
   * - Only runs for booking-based access mode
   * - Checks if BOOKING_ATTENDED already exists for the booking
   * - If not exists: Finds BOOKING_CREATED activity and updates it to BOOKING_ATTENDED
   * - If BOOKING_CREATED not found: Does nothing (no activity created)
   * - If already exists: Does nothing (no duplicates)
   * - Grants referral credits if this is user's first class attendance
   *
   * @param user - User object with inviter relation
   * @param studio - Studio object with country.door_access_provider and doorAccessSettings relations
   * @param options - Options object
   * @param options.doorId - Door ID
   * @param options.coordinates - User coordinates
   * @param options.bookingsToday - Array of bookings for today (already validated)
   * @returns Promise that resolves to RecordBookingAttendedResult:
   *   - `isError: true` - Error case (no provider, Kisi provider, no bookings, no BOOKING_CREATED activity)
   *   - `isError: false, isFirstCheckin: false` - User is already checked in
   *   - `isError: false, isFirstCheckin: true` - First time check-in (booking was updated)
   */
  async recordBookingAttendedActivity(
    user: any,
    studio: any,
    options: {
      doorId: string;
      coordinates: any;
      bookingsToday?: any[];
    },
  ): Promise<RecordBookingAttendedResult> {
    // Extract provider name and access control type from studio object
    const providerName = studio.country?.door_access_provider?.name;
    if (!providerName || providerName === DoorAccessProviderType.KISI) {
      // Not applicable for this provider - error case
      return { isError: true, isFirstCheckin: false };
    }

    const { doorId, coordinates, bookingsToday = [] } = options;

    // Safety check: if no bookings at studio, skip activity tracking
    // This shouldn't happen if validations passed, but prevents crash
    const bookingsAtStudio = bookingsToday.filter(
      (booking) => booking.studio_id === studio.id,
    );

    if (bookingsAtStudio.length === 0) {
      // No bookings at this studio - error case
      return { isError: true, isFirstCheckin: false };
    }

    // Find the earliest booking (bookings are already validated to be within unlock window)
    // Sort by date ascending - UTC timestamps maintain the same relative order regardless of timezone
    const sortedBookings = [...bookingsAtStudio].sort(
      (a, b) => a.date.getTime() - b.date.getTime(),
    );
    const closestBooking = sortedBookings[0];

    const bookingId = closestBooking.id;

    // Check if BOOKING_ATTENDED activity already exists for this booking
    // Use the already-loaded booking.activity relation
    const bookingAttendedActivity = closestBooking.activity?.find(
      (item: { type: ActivityType }) =>
        item.type === ActivityType.BOOKING_ATTENDED,
    );

    // If BOOKING_ATTENDED already exists, return already checked in
    if (bookingAttendedActivity) {
      return { isError: false, isFirstCheckin: false };
    }

    // Atomically find, update activity, and grant referral credits if needed
    // This prevents race conditions where concurrent requests could grant credits multiple times
    let wasUpdated = false;
    await this.prismaService.$transaction(async (tx) => {
      // Find the BOOKING_CREATED activity for this booking
      const bookingCreatedActivity = await tx.activity.findFirst({
        where: {
          booking_id: bookingId,
          user_id: user.id,
          type: ActivityType.BOOKING_CREATED,
        },
      });

      // If no BOOKING_CREATED activity found, do nothing (similar to Kisi workflow)
      // This is an error case - booking exists but no BOOKING_CREATED activity
      if (!bookingCreatedActivity) {
        return;
      }

      // Update the BOOKING_CREATED activity to BOOKING_ATTENDED
      const accessControlType =
        providerName === DoorAccessProviderType.VERKADA
          ? studio.doorAccessSettings?.accessControlType
          : null;
      const { nowUtc: now } = getTodayDateRangeInUtc(studio.timezone);

      const activityUpdate = this.buildActivityObject(
        user,
        ActivityType.BOOKING_ATTENDED,
        providerName,
        {
          userId: user.id,
          studioId: studio.id,
          doorId,
          coordinates,
        } as UnlockDoorParams,
        studio,
        {
          status: 'success',
          accessControlType,
          now,
        },
      );

      await tx.activity.update({
        where: { id: bookingCreatedActivity.id },
        data: {
          ...activityUpdate,
          event_name: ActivityTypes[ActivityType.BOOKING_ATTENDED],
          type: ActivityType.BOOKING_ATTENDED,
        },
      });

      wasUpdated = true;

      // Check if this was user's first class attendance AFTER updating the activity
      // Count should now be 1 if this was the first attendance
      const attendedBookingsCount = await tx.activity.count({
        where: {
          user_id: user.id,
          type: ActivityType.BOOKING_ATTENDED,
        },
      });

      const isFirstClassAttendance = attendedBookingsCount === 1;

      // Award referral credits if this is user's first class attendance
      if (user.inviter?.inviter_id && isFirstClassAttendance) {
        await tx.user.update({
          where: { id: user.inviter.inviter_id },
          data: {
            non_expiring_credits: { increment: 3 },
          },
        });
      }
    });

    // If we didn't update, it means no BOOKING_CREATED activity was found (error case)
    if (!wasUpdated) {
      return { isError: true, isFirstCheckin: false };
    }

    // Successfully updated - first time check-in
    return { isError: false, isFirstCheckin: true };
  }

  /**
   * Tracks door check-in activity and Segment event after unlock operation.
   * This should be called after the unlock request completes (success or failure).
   *
   * @param user - User object
   * @param studio - Studio object with country.door_access_provider and doorAccessSettings relations
   * @param params - Unlock door parameters
   * @param isSuccess - Whether the unlock was successful
   * @param eventLabel - Optional event label for failure scenarios
   * @returns Promise that resolves when activity is tracked
   */
  async trackDoorUnlockActivity(
    user: any,
    studio: any,
    params: UnlockDoorParams,
    isSuccess: boolean,
    eventLabel: string | null = null,
  ): Promise<void> {
    // Extract provider name and access control type from studio object
    const providerName = studio.country?.door_access_provider?.name;
    if (!providerName) {
      return;
    }

    // Skip for Kisi - it's handled via webhook
    if (providerName === DoorAccessProviderType.KISI) {
      return;
    }

    const { doorId } = params;
    const accessControlType =
      providerName === DoorAccessProviderType.VERKADA
        ? studio.doorAccessSettings?.accessControlType
        : null;
    // Get current time in UTC for consistency
    const { nowUtc: now } = getTodayDateRangeInUtc(studio.timezone);
    const activityTypeEnum = mapProviderToActivityType(providerName, isSuccess);
    const status = isSuccess ? 'success' : 'failed';

    // Create door check-in activity
    const activity = this.buildActivityObject(
      user,
      activityTypeEnum,
      providerName,
      params,
      studio,
      {
        status,
        accessControlType,
        eventLabel,
        now,
      },
    );

    await this.activityService.create(activity);

    // Track Segment event
    await this.trackUnlockSegmentEvent(
      user,
      studio,
      doorId,
      providerName,
      isSuccess,
      eventLabel,
      {
        userCoordinates: params.coordinates,
        studioCoordinates: {
          latitude: studio.lat,
          longitude: studio.long,
        },
      },
    );
  }

  /**
   * Tracks Segment event for door unlock (success or failure)
   * @param user - User object
   * @param studio - Studio object
   * @param doorId - Door ID
   * @param providerName - Door access provider name
   * @param isSuccess - Whether unlock was successful
   * @param eventLabel - Event label for failure scenarios
   */
  private async trackUnlockSegmentEvent(
    user: any,
    studio: any,
    doorId: string,
    providerName: string,
    isSuccess: boolean = true,
    eventLabel: string | null = null,
    data: any = {},
  ): Promise<void> {
    try {
      // Use UTC time for consistency with booking time checks
      const { nowUtc: now } = getTodayDateRangeInUtc(studio.timezone);
      const { metrics } = await DoorAccessCommonMetrics(
        user.email,
        providerName,
      );
      const eventName = isSuccess ? 'DOOR_UNLOCK' : 'DOOR_UNLOCK_FAILED';
      const unlockStatus = isSuccess ? 'success' : 'failed';

      const properties: any = {
        ...metrics,
        entry_time: now,
        unlock_status: unlockStatus,
        studio: studio.name,
        studio_id: studio.id,
        door_id: doorId,
        ...data,
      };

      // Only include failure_reason for failure scenarios when eventLabel is provided
      if (!isSuccess && eventLabel) {
        properties.failure_reason = eventLabel;
      }

      await this.analyticsService.track(
        eventName,
        { userId: user.id },
        properties,
      );
    } catch (error) {
      // No need to throw error if Segment tracking fails
      // Log silently to avoid breaking the unlock flow
      console.error('Segment tracking error:', error);
    }
  }

  /**
   * Tracks activity for door unlock validation errors
   * @param error - The validation error response
   * @param errorResponseType - The status to check for
   * @param user - User object
   * @param studio - Studio object
   * @param params - Unlock door parameters
   */
  async trackValidationErrorActivity(
    error: UnlockDoorResponseWithHttpStatus | null,
    errorResponseType: DoorUnlockStatusResponseType,
    user: any,
    studio: any,
    params: UnlockDoorParams,
  ): Promise<void> {
    if (!error || error.status !== errorResponseType) {
      return;
    }

    // Extract provider name and access control type from studio object
    const providerName = studio.country?.door_access_provider?.name;
    if (!providerName) {
      return;
    }

    // Skip for Kisi - it's handled via webhook
    if (providerName === DoorAccessProviderType.KISI) {
      return;
    }

    try {
      const accessControlType =
        providerName === DoorAccessProviderType.VERKADA
          ? studio.doorAccessSettings?.accessControlType
          : null;

      // Get current time in UTC for consistency
      const { nowUtc: now } = getTodayDateRangeInUtc(studio.timezone);
      const activityTypeEnum = mapProviderToActivityType(providerName, false); // false = failure
      const eventLabel = ActivityEventNames[errorResponseType] || null;

      // Create failure activity
      const activity = this.buildActivityObject(
        user,
        activityTypeEnum,
        providerName,
        params,
        studio,
        {
          status: 'failed',
          accessControlType,
          eventLabel,
          now,
        },
      );

      await this.activityService.create(activity);

      // Track Segment event for failure
      await this.trackUnlockSegmentEvent(
        user,
        studio,
        params.doorId,
        providerName,
        false, // isSuccess = false
        eventLabel,
        {
          userCoordinates: params.coordinates,
          studioCoordinates: {
            latitude: studio.lat,
            longitude: studio.long,
          },
        },
      );
    } catch (activityTrackingError) {
      // No need to throw error if activity tracking fails
      // Log silently to avoid breaking the unlock flow
      console.error(
        'Validation error activity tracking error:',
        activityTrackingError,
      );
    }
  }
}

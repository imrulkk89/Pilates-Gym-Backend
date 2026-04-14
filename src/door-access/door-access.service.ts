import { Injectable, Logger } from '@nestjs/common';
import { UserWithDoorAccessProvider } from 'src/users/types';
import { DoorAccessProviderFactory } from './factory/door-access-provider.factory';
import { DoorAccessProvider } from './interfaces/door-access-provider.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  UnlockDoorParams,
  UnlockDoorRequestParams,
} from './types/unlock-door-params.interface';
import { DoorUnlockStatusResponseType } from './types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from './types/unlock-door-response.interface';
import { LoggerService } from 'src/common/lib/logger.service';
import { mapStatusToResponse } from './helpers/unlock-door-response.helper';
import { UnlockDoorValidator } from './helpers/unlock-door-validator.helper';
import { UnlockDoorDataFetcher } from './helpers/unlock-door-data-fetcher.helper';
import { mapProviderErrorToResponse } from './helpers/error-handler.helper';
import { ActivityService } from 'src/activity/activity.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { BookingService } from 'src/booking/booking.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { AccessControlType, ScheduledJobType } from '@prisma/client';
import {
  ActivityTrackingHelper,
  BookingWithClassAndActivity,
} from './helpers/activity-tracking.helper';
import { BookingsHelper } from './helpers/bookings.helper';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { addMinutes } from 'date-fns';

/**
 * Service that provides a clean, provider-agnostic interface for door access operations.
 * This service uses the DoorAccessProviderFactory to resolve the correct provider
 * based on the user's country or provider type.
 *
 * Business logic should use this service instead of directly accessing provider implementations.
 */
@Injectable()
export class DoorAccessService {
  private readonly logger = new Logger(DoorAccessService.name);

  constructor(
    private readonly providerFactory: DoorAccessProviderFactory,
    private readonly prismaService: PrismaService,
    private readonly loggerService: LoggerService,
    private readonly activityService: ActivityService,
    private readonly analyticsService: AnalyticsService,
    private readonly bookingService: BookingService,
    private readonly invoiceService: InvoiceService,
    private readonly schedulerService: SchedulerService,
  ) {}

  /**
   * Provisions a user in the door access system.
   * Automatically resolves the correct provider based on the user's country.
   *
   * @param user - User object with country and door_access_provider relation
   * @returns Promise resolving to true if successful, false if no provider handles this user
   * @throws Error if provisioning fails
   */
  async provisionUser(user: UserWithDoorAccessProvider): Promise<boolean> {
    const provider = await this.resolveProvider(user);
    if (!provider) {
      return false;
    }

    return await provider.provisionUser(user);
  }

  /**
   * Revokes a user from door access provider.
   * Automatically resolves the correct provider based on the user's country.
   *
   * @param user - User object with country and door_access_provider relation
   * @returns Promise resolving to true if successful, false if no provider handles this user
   * @throws Error if revocation fails
   */
  async revokeUser(user: UserWithDoorAccessProvider): Promise<boolean> {
    const provider = await this.resolveProvider(user);
    if (!provider) {
      return false;
    }

    return await provider.revokeUser(user);
  }

  /**
   * Updates a member email in the resolved door access provider.
   * Returns false when the provider doesn't support member email updates.
   *
   * @param user - User object with country and door_access_provider relation
   * @param newEmail - New email to set for the provider member
   * @returns Promise resolving to true if successful, false if unsupported/no provider
   * @throws Error if provider update fails
   */
  async updateMemberEmail(
    user: UserWithDoorAccessProvider,
    newEmail: string,
  ): Promise<boolean> {
    const provider = await this.resolveProvider(user);
    if (!provider?.updateMemberEmail) return false;

    return await provider.updateMemberEmail(user, newEmail);
  }

  /**
   * Resolves the correct provider for a user based on their country.
   *
   * @param user - User object with country and door_access_provider relation
   * @returns The provider instance, or null if no provider is configured
   */
  private async resolveProvider(
    user: UserWithDoorAccessProvider,
  ): Promise<DoorAccessProvider | null> {
    // First, try to get provider from the user's country's door_access_provider relation
    const doorAccessProvider = user.country?.door_access_provider;

    if (doorAccessProvider) {
      try {
        return this.providerFactory.getProviderByType(doorAccessProvider.name);
      } catch (error) {
        // Provider type exists in DB but not registered in factory
        this.loggerService.exception(this.logger, error, {
          transactionName: 'DoorAccess - unregistered provider type',
          context: {
            user: {
              id: user.id,
              country_code: user.country?.country_code,
            },
          },
        });
        return null;
      }
    }

    // Fallback: try to resolve by country code
    if (user.country?.country_code) {
      try {
        return await this.providerFactory.getProviderByCountry(
          user.country.country_code,
        );
      } catch (error) {
        // No provider configured for this country
        this.loggerService.exception(this.logger, error, {
          transactionName: 'DoorAccess - no provider configured',
          context: {
            user: {
              id: user.id,
              country_code: user.country?.country_code,
            },
          },
        });
        return null;
      }
    }

    return null;
  }

  /**
   * Unlocks a door for a user at a specific studio.
   * Handles all business logic including validations, access control checks, and provider resolution.
   *
   * @param params - Unlock door parameters
   * @param params.userId - The user ID
   * @param params.studioId - The studio ID
   * @returns Promise resolving to UnlockDoorResponseWithHttpStatus (httpStatus is used by controller, not in JSON payload)
   */
  async unlockDoor(
    params: UnlockDoorParams,
  ): Promise<UnlockDoorResponseWithHttpStatus> {
    const { userId, studioId, doorId, coordinates } = params;

    // Initialize data fetcher
    const dataFetcher = new UnlockDoorDataFetcher(
      this.prismaService,
      this.loggerService,
      this.logger,
      this.bookingService,
      this.invoiceService,
    );

    // Initialize validator
    const validator = new UnlockDoorValidator(
      this.prismaService,
      this.loggerService,
      this.logger,
      this.bookingService,
    );

    // Fetch user (with subscription, country with door access provider, studio, inviter for referral credits on successful unlock)
    const { user, error: userError } = await dataFetcher.fetchUser(
      userId,
      studioId,
      { includeInviter: true },
    );
    if (userError) return userError;

    // Fetch studio with required relations
    const { studio, error: studioError } = await dataFetcher.fetchStudio(
      studioId,
      userId,
    );
    if (studioError) return studioError;

    // Create activity tracking helper once and reuse it for all validation errors and unlock tracking
    const bookingsHelper = new BookingsHelper();
    const activityTrackingHelper = new ActivityTrackingHelper(
      this.prismaService,
      this.activityService,
      this.analyticsService,
      bookingsHelper,
    );

    // Validation scenarios
    // Validation scenario 1 - invalid QR code - check if QR code is valid
    const invalidQRCodeError = validator.validateQRCode(studio, params);
    if (invalidQRCodeError) return invalidQRCodeError;

    // Validation scenario 2 - user not at studio - check if user is at the studio
    const notAtStudioError = await validator.validateUserNotAtStudio(
      coordinates,
      studio,
      user,
    );
    if (notAtStudioError) {
      // Track activity for not at studio error
      await activityTrackingHelper.trackValidationErrorActivity(
        notAtStudioError,
        DoorUnlockStatusResponseType.not_at_studio,
        user,
        studio,
        { userId, studioId, doorId, coordinates } as UnlockDoorParams,
      );
      return notAtStudioError;
    }

    // Passed QR code and Geo Radius Validations
    // Get door access control type from studio (already fetched)
    // Based on the door access control type, we will validate the next steps
    const accessControlType =
      studio.doorAccessSettings?.accessControlType ??
      AccessControlType.BOOKING_CONTROL_ACCESS;

    const isStudioInBookingControlAccessMode =
      accessControlType === AccessControlType.BOOKING_CONTROL_ACCESS;

    // Fetch bookings for today (already filtered to exclude ended bookings)
    const bookingsToday = await dataFetcher.fetchBookingsToday(
      user,
      studio,
      false,
    );

    if (isStudioInBookingControlAccessMode) {
      // Validation scenario 3 - no bookings today - check if user has any bookings today
      const noBookingError = validator.validateNoBookingToday(
        bookingsToday,
        user,
        studio,
      );
      if (noBookingError) {
        if (
          noBookingError.status ===
          DoorUnlockStatusResponseType.no_booking_today
        ) {
          await activityTrackingHelper.trackValidationErrorActivity(
            noBookingError,
            DoorUnlockStatusResponseType.no_booking_today,
            user,
            studio,
            { userId, studioId, doorId, coordinates } as UnlockDoorParams,
          );
        }
        return noBookingError;
      }
    }

    // Validation scenario 4 - wrong studio - check if booking's studio matches requested studio
    const wrongStudioError = await validator.validateWrongStudio(
      user,
      studio,
      bookingsToday,
    );
    if (wrongStudioError) {
      await activityTrackingHelper.trackValidationErrorActivity(
        wrongStudioError,
        DoorUnlockStatusResponseType.wrong_studio,
        user,
        studio,
        { userId, studioId, doorId, coordinates } as UnlockDoorParams,
      );
      return wrongStudioError;
    }

    if (isStudioInBookingControlAccessMode) {
      // Validation scenario 5 - early check-in - check if user has any bookings today within the time window
      const bookingAccessControlError = await validator.validateEarlyCheckin(
        user,
        studio,
        bookingsToday,
      );
      if (bookingAccessControlError) {
        if (
          bookingAccessControlError.status ===
          DoorUnlockStatusResponseType.early_check_in
        ) {
          await activityTrackingHelper.trackValidationErrorActivity(
            bookingAccessControlError,
            DoorUnlockStatusResponseType.early_check_in,
            user,
            studio,
            { userId, studioId, doorId, coordinates } as UnlockDoorParams,
          );
        }
        return bookingAccessControlError;
      }
    }

    // All Validations passed
    // Proceed to register activity and trigger door unlock operation
    // Note: doorAccessProvider existence is already validated in fetchStudio (line 171 returns early if missing)
    // This try-catch only handles the case where provider exists in DB but isn't registered in factory
    const doorAccessProvider = studio.country?.door_access_provider;

    // Defensive check (should never happen, but protects against edge cases)
    if (!doorAccessProvider) {
      this.loggerService.error(
        this.logger,
        `Unexpected: doorAccessProvider is null after fetchStudio validation. userId: ${userId}, studioId: ${studioId}`,
        {
          transactionName: 'DoorAccess - unexpected null doorAccessProvider',
          context: {
            unlock: {
              userId,
              studioId,
            },
          },
        },
      );
      return mapStatusToResponse(DoorUnlockStatusResponseType.error, {
        message:
          'Door access is not configured for this studio. Please contact support for assistance.',
      });
    }

    let provider: DoorAccessProvider;
    try {
      // Fetch provider using factory helper method
      // This may throw if provider type exists in DB but is not registered in factory
      provider = this.providerFactory.getProviderByType(
        doorAccessProvider.name,
      );
    } catch (error) {
      this.loggerService.exception(this.logger, error, {
        transactionName: 'DoorAccess - unregistered provider type',
        context: {
          unlock: {
            userId,
            studioId,
            providerType: doorAccessProvider.name,
          },
        },
      });
      return mapStatusToResponse(DoorUnlockStatusResponseType.error, {
        message: `Door access provider '${doorAccessProvider.name}' is not available`,
      });
    }

    // Provider-specific validations and unlock
    // The provider will handle its own validations (e.g., Verkada checks for verkada_id, Kisi checks for kisi_id)
    try {
      // Record BOOKING_ATTENDED activity before unlock if user has valid bookings at this studio
      // Returns result indicating if this is first check-in or already checked in
      // This ensures booking attendance is recorded even if unlock fails, regardless of access mode
      // This prevents users from being incorrectly charged No Show Fees when they visit the studio
      // Also handles referral credits atomically to prevent race conditions
      const bookingAttendedResult =
        await activityTrackingHelper.recordBookingAttendedActivity(
          user,
          studio,
          {
            doorId,
            coordinates,
            bookingsToday,
          },
        );

      // Trigger door unlock operation
      await provider.unlockDoor({
        user,
        doorId,
      } as UnlockDoorRequestParams);

      // Track door check-in activity and Segment event
      await activityTrackingHelper.trackDoorUnlockActivity(
        user,
        studio,
        { userId, studioId, doorId, coordinates } as UnlockDoorParams,
        true, // isSuccess
        null, // eventLabel
      );

      // If booking was already checked in, return already_checked_in response
      if (
        !bookingAttendedResult.isError &&
        !bookingAttendedResult.isFirstCheckin
      ) {
        return mapStatusToResponse(
          DoorUnlockStatusResponseType.already_checked_in,
        );
      }

      // Schedule post-class celebration notification for newly attended bookings
      if (
        bookingAttendedResult.isFirstCheckin &&
        bookingAttendedResult.attendedBookings?.length
      ) {
        this.schedulePostClassCelebrations(
          user,
          studio,
          [bookingAttendedResult.attendedBookings[0]],
        ).catch((err) =>
          this.logger.error(
            `Failed to schedule celebrations: ${err instanceof Error ? err.message : String(err)}`,
          ),
        );
      }

      return mapStatusToResponse(DoorUnlockStatusResponseType.opened, {
        message:
          'The door is unlocked. Enjoy your session, have a great class!',
        title: `Welcome ${user.first_name}`,
      });
    } catch (error) {
      this.loggerService.exception(this.logger, error, {
        transactionName: 'DoorAccess - unlockDoor error',
        context: {
          unlock: {
            userId,
            studioId,
            providerType: doorAccessProvider.name,
          },
        },
      });

      // Map provider error to appropriate response
      const errorResponse = mapProviderErrorToResponse(error);
      const message =
        error instanceof Error ? error.message : 'Failed to unlock door';
      const finalResponse =
        errorResponse ||
        mapStatusToResponse(DoorUnlockStatusResponseType.error, { message });

      // Track door check-in activity and Segment event after failed unlock
      await activityTrackingHelper.trackDoorUnlockActivity(
        user,
        studio,
        { userId, studioId, doorId, coordinates } as UnlockDoorParams,
        false, // isSuccess
        finalResponse.msgDescription || null, // eventLabel
      );

      return finalResponse;
    }
  }

  /**
   * Schedules a POST_CLASS_CELEBRATION notification for each attended booking,
   * firing 60 minutes after the class ends.
   */
  private async schedulePostClassCelebrations(
    user: { id: string },
    studio: { id: string },
    attendedBookings: BookingWithClassAndActivity[],
  ): Promise<void> {
    for (const booking of attendedBookings) {
      try {
        const classInstance = booking.class;
        if (!classInstance?.end_date) continue;

        const executeAt = addMinutes(new Date(classInstance.end_date), 60);

        await this.schedulerService.createOrUpdateSchedule(
          executeAt,
          ScheduledJobType.POST_CLASS_CELEBRATION,
          true,
          {
            user_id: user.id,
            booking_id: booking.id,
            studio_id: studio.id,
            class_type_id: classInstance.class_type_id,
            class_template_id: classInstance.class_template_id,
            start_time: classInstance.start_time,
            class_end_date: classInstance.end_date,
          },
        );
      } catch (error) {
        const message =
          error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Failed to schedule post-class celebration for booking ${booking.id}: ${message}`,
        );
      }
    }
  }
}

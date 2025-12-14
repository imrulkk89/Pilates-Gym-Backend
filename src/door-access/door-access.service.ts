import { Injectable, Logger } from '@nestjs/common';
import { UserWithDoorAccessProvider } from 'src/users/types';
import { DoorAccessProviderFactory } from './factory/door-access-provider.factory';
import { DoorAccessProvider } from './interfaces/door-access-provider.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import { UnlockDoorParams } from './types/unlock-door-params.interface';
import { DoorUnlockStatusResponseType } from './types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from './types/unlock-door-response.interface';
import { LoggerService } from 'src/common/lib/logger.service';
import { mapStatusToResponse } from './helpers/unlock-door-response.helper';
import { UnlockDoorValidator } from './helpers/unlock-door-validator.helper';
import { UnlockDoorDataFetcher } from './helpers/unlock-door-data-fetcher.helper';
import { mapProviderErrorToResponse } from './helpers/error-handler.helper';
import { ActivityService } from 'src/activity/activity.service';
import { ActivityEventNames, ActivityType, ActivityTypes } from 'src/activity/types/activityTypes';
import { AnalyticsService } from 'src/segment/analytics.service';
import { BookingService } from 'src/booking/booking.service';
import { DoorAccessCommonMetrics } from 'src/segment/common/metrics';
import { AccessControlType, DoorAccessProviderType } from '@prisma/client';
import { BookingsHelper } from './helpers/bookings.helper';
import { mapProviderToActivityType } from './helpers/activity-type-mapper.helper';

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

    // Initialize helpers
    const dataFetcher = new UnlockDoorDataFetcher(
      this.prismaService,
      this.loggerService,
      this.logger,
      this.bookingService,
    );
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
      true, // Include inviter for referral credits
    );
    if (userError) return userError;

    // Fetch studio with required relations
    const { studio, error: studioError } = await dataFetcher.fetchStudio(
      studioId,
      userId,
    );
    if (studioError) return studioError;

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
      await this.trackValidationErrorActivity(
        notAtStudioError,
        DoorUnlockStatusResponseType.not_at_studio,
        { userId, studioId, doorId, coordinates } as UnlockDoorParams,
        studio,
        'DoorAccess - not at studio activity tracking error',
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

    // Fetch bookings for today (only if booking-based access)
    const bookingsToday = await dataFetcher.fetchBookingsToday(
      user,
      studio,
      isStudioInBookingControlAccessMode,
    );

    if (isStudioInBookingControlAccessMode) {
      // Validation scenario 3 - no bookings today - check if user has any bookings today
      const noBookingError = validator.validateNoBookingToday(bookingsToday, user, studio);
      if (noBookingError) {
        if (noBookingError.status === DoorUnlockStatusResponseType.no_booking_today) {
          await this.trackValidationErrorActivity(
            noBookingError,
            DoorUnlockStatusResponseType.no_booking_today,
            { userId, studioId, doorId, coordinates } as UnlockDoorParams,
            studio,
            'DoorAccess - no booking today activity tracking error',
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
      await this.trackValidationErrorActivity(
        wrongStudioError,
        DoorUnlockStatusResponseType.wrong_studio,
        { userId, studioId, doorId, coordinates } as UnlockDoorParams,
        studio,
        'DoorAccess - wrong studio activity tracking error',
      );
      return wrongStudioError;
    }

    if (isStudioInBookingControlAccessMode) {
      // Validation scenario 5 - early check-in - check if user has any bookings today within the time window
      const bookingAccessControlError = await validator.validateBookingAccessControl(
        user,
        studio,
        bookingsToday,
      );
      if (bookingAccessControlError) {
        if (
          bookingAccessControlError.status === DoorUnlockStatusResponseType.early_check_in
        ) {
          await this.trackValidationErrorActivity(
            bookingAccessControlError,
            DoorUnlockStatusResponseType.early_check_in,
            { userId, studioId, doorId, coordinates } as UnlockDoorParams,
            studio,
            'DoorAccess - early check-in activity tracking error',
          );
        }
        return bookingAccessControlError;
      }
    }

    // Step 8: Get the provider instance
    const doorAccessProvider = studio.country?.door_access_provider;
    let provider: DoorAccessProvider;
    try {
      // Guard against studio not configured with a door access provider
      if (!doorAccessProvider) {
        throw new Error('No door access provider configured for this studio');
      }

      // Fetch provider using factory helper method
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
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        `Door access provider '${doorAccessProvider.name}' is not available`,
      );
    }

    // Step 9: Provider-specific validations and unlock
    // The provider will handle its own validations (e.g., Verkada checks for verkada_id)
    try {
      // Door unlock operation
      // await provider.unlockDoor({
      //   userId: user.id,
      //   studioId,
      //   doorId,
      //   coordinates,
      // } as UnlockDoorParams);

      // Follow up operations after successful door unlock
      // Track successful check-in in activity
      // Pass user and bookingsToday to avoid redundant DB calls
      // try {
      //   await this.trackCheckInEventInActivityAndSegment(
      //     {
      //       userId: user.id,
      //       studioId,
      //       doorId,
      //       coordinates,
      //     } as UnlockDoorParams,
      //     {
      //       studio,
      //       providerName: doorAccessProvider.name,
      //       isSuccess: true,
      //       user, // Pass user to avoid redundant fetch
      //       bookingsToday, // Pass bookings to avoid redundant fetch
      //     },
      //   );
      // } catch (activityTrackingError) {
      //   // No need to throw error if activity tracking fails
      //   this.loggerService.exception(this.logger, activityTrackingError, {
      //     transactionName: 'DoorAccess - activityTrackingError error',
      //   });
      // }

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.opened,
        'The door is unlocked. Enjoy your session, have a great class!',
        `Welcome ${user.first_name}`,
      );
    } catch (error: any) {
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
      return (
        errorResponse ||
        mapStatusToResponse(
          DoorUnlockStatusResponseType.error,
          error?.message || 'Failed to unlock door',
        )
      );
    }
  }

  /**
   * Tracks activity for door unlock validation errors
   * @param error - The validation error response
   * @param errorStatus - The status to check for (or pass the actual error.status for multiple status checks)
   * @param unlockDoorParams - Unlock door parameters
   * @param studio - Studio object
   * @param transactionName - Name for logging
   */
  private async trackValidationErrorActivity(
    error: UnlockDoorResponseWithHttpStatus | null,
    errorResponseType: DoorUnlockStatusResponseType,
    unlockDoorParams: UnlockDoorParams,
    studio: any,
    transactionName: string,
  ): Promise<void> {
    if (!error || error.status !== errorResponseType) {
      return;
    }

    try {
      const providerName = studio.country?.door_access_provider?.name;
      if (providerName) {
        // await this.trackCheckInEventInActivityAndSegment(unlockDoorParams, {
        //   studio,
        //   providerName,
        //   isSuccess: false, // Validation errors
        //   eventLabel: ActivityEventNames?.[errorResponseType],
        // });
      }
    } catch (activityTrackingError) {
      // No need to throw error if activity tracking fails
      this.loggerService.exception(this.logger, activityTrackingError, {
        transactionName,
      });
    }
  }

  /**
   * Builds an activity object for door unlock events
   * @param user - User object
   * @param activityTypeEnum - ActivityType enum value
   * @param status - Activity status ('success' or 'failed')
   * @param providerName - Door access provider name
   * @param params - Unlock door parameters
   * @param studio - Studio object
   * @param accessControlType - Access control type (for Verkada)
   * @param eventLabel - Event label for event_data
   * @param now - Current timestamp
   * @returns Activity object
   */
  private buildActivityObject(
    user: any,
    activityTypeEnum: ActivityType,
    status: string,
    providerName: string,
    params: UnlockDoorParams,
    studio: any,
    accessControlType: string | null,
    eventLabel: string | null,
    now: Date,
  ): any {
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
   * Tracks activity and segment events for door unlock (success or failure)
   * Currently only supports Verkada - Kisi is handled via webhook
   */
  // private async trackCheckInEventInActivityAndSegment(
  //   params: UnlockDoorParams,
  //   options: {
  //     studio: any;
  //     providerName: string;
  //     isSuccess?: boolean;
  //     eventLabel?: string | null;
  //     user?: any; // Optional user object to avoid redundant fetch
  //     bookingsToday?: any[]; // Optional bookings array to avoid redundant fetch
  //   },
  // ): Promise<void> {
  //   const {
  //     studio,
  //     providerName,
  //     isSuccess = true,
  //     eventLabel = null,
  //     user,
  //     bookingsToday,
  //   } = options;
  //   // Skip tracking for Kisi - it's handled via webhook
  //   if (providerName === DoorAccessProviderType.KISI) {
  //     return;
  //   }

  //   const { userId, doorId } = params;
  //   const now = new Date();

  //   // Use provided user or fetch if not provided
  //   let userData = user;
  //   if (!userData) {
  //     userData = await this.prismaService.user.findUnique({
  //       where: { id: userId },
  //       include: {
  //         inviter: isSuccess ? true : undefined,
  //       },
  //     });

  //     if (!userData) {
  //       throw new Error(`User not found: ${userId}`);
  //     }
  //   }

  //   // Capture access control type for event_data only for Verkada
  //   const accessControlType = providerName === DoorAccessProviderType.VERKADA ?
  //     studio.doorAccessSettings?.accessControlType : null;

  //   const status = isSuccess ? 'success' : 'failed';

  //   // Map provider name to ActivityType enum for ActivityTypes lookup
  //   const activityTypeEnum = mapProviderToActivityType(providerName, isSuccess);

  //   // Create activity record
  //   const activity = this.buildActivityObject(
  //     userData,
  //     activityTypeEnum,
  //     status,
  //     providerName,
  //     params,
  //     studio,
  //     accessControlType,
  //     eventLabel,
  //     now,
  //   );

  //   // Always process bookings for both success and failure (matching Kisi pattern)
  //   // Use provided bookings or fetch if not provided
  //   const bookingsHelper = new BookingsHelper(this.bookingService);

  //   const {
  //     bookingId,
  //     bookingActivity,
  //     shouldCheckInClass,
  //   } = await bookingsHelper.findBookingForUnlock(
  //     userData.id,
  //     studio,
  //     bookingsToday, // Pass bookings to avoid redundant fetch
  //   );

  //   // For successful unlocks: update booking to attended if check-in is valid
  //   if (isSuccess && shouldCheckInClass && bookingActivity && bookingActivity.type === ActivityType.BOOKING_CREATED) {
  //     // Perform attendance check, activity update, and credit grant atomically within a transaction
  //     // to prevent race conditions with concurrent workers
  //     await this.prismaService.$transaction(async (tx) => {
  //       // Check if user has attended any class BEFORE updating the activity
  //       // This check must happen within the transaction to avoid race conditions
  //       const attendedBookingsCount = await tx.activity.count({
  //         where: { user_id: userData.id, type: ActivityType.BOOKING_ATTENDED },
  //       });
  //       const classAttendedBefore = attendedBookingsCount > 0;

  //       // Update activity to BOOKING_ATTENDED
  //       await tx.activity.update({
  //         where: { id: bookingActivity.id },
  //         data: {
  //           ...activity,
  //           event_name: ActivityTypes[ActivityType.BOOKING_ATTENDED],
  //           type: ActivityType.BOOKING_ATTENDED,
  //           booking_id: bookingId,
  //         },
  //       });

  //       // Provide non expiry credits to the referrer if invited user attended class for the first time
  //       if (userData.inviter?.inviter_id && !classAttendedBefore) {
  //         await tx.user.update({
  //           where: { id: userData.inviter.inviter_id },
  //           data: {
  //             non_expiring_credits: { increment: 3 },
  //           },
  //         });
  //       }
  //     });

  //     // Track Segment event for successful check-in
  //     await this.trackUnlockSegmentEvent(
  //       userData,
  //       studio,
  //       doorId,
  //       providerName,
  //       isSuccess,
  //       eventLabel,
  //     );

  //     return;
  //   }

  //   // For both success and failure: attach booking_id if found (but don't mark as attended for failures)
  //   if (bookingId) {
  //     activity.booking_id = bookingId;
  //   }

  //   // Create new activity
  //   await this.activityService.create(activity);

  //   // Track Segment event
  //   await this.trackUnlockSegmentEvent(
  //     userData,
  //     studio,
  //     doorId,
  //     providerName,
  //     isSuccess,
  //     eventLabel,
  //   );
  // }

  /**
   * Tracks Segment event for door unlock (success or failure)
   */
  private async trackUnlockSegmentEvent(
    user: any,
    studio: any,
    doorId: string,
    providerName: string,
    isSuccess: boolean = true,
    eventLabel: string | null = null,
  ): Promise<void> {
    try {
      const now = new Date();
      const { metrics } = await DoorAccessCommonMetrics(user.email, providerName);
      const eventName = isSuccess ? 'DOOR_UNLOCK' : 'DOOR_UNLOCK_FAILED';
      const unlockStatus = isSuccess ? 'success' : 'failed';

      const properties: any = {
        ...metrics,
        entry_time: now,
        unlock_status: unlockStatus,
        studio: studio.name,
        studio_id: studio.id,
        door_id: doorId,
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
      this.loggerService.exception(this.logger, error, {
        transactionName: 'DoorAccess - Segment error',
      });
    }
  }

}

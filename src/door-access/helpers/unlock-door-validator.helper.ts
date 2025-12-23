import { Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { LoggerService } from 'src/common/lib/logger.service';
import { BookingService } from 'src/booking/booking.service';
import { StudioWithDoorAccess } from '../types/studio-with-door-access.interface';
import { DoorUnlockStatusResponseType } from '../types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from '../types/unlock-door-response.interface';
import { mapStatusToResponse } from './unlock-door-response.helper';
import { calculateDistance } from './distance.helper';
import { Coordinates, UnlockDoorParams } from '../types/unlock-door-params.interface';
import { UNLOCK_STUDIO_RADIUS } from './door-access.constants';
import { AccessControlType } from '@prisma/client';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { BookingsHelper } from './bookings.helper';
import { getTodayDateRangeInUtc } from 'src/helpers/date-converters';

/**
 * Helper class for validating door unlock requests.
 * Encapsulates all validation logic to keep the main service clean and testable.
 */
export class UnlockDoorValidator {

  constructor(
    private readonly prismaService: PrismaService,
    private readonly loggerService: LoggerService,
    private readonly logger: Logger,
    private readonly bookingService: BookingService,
  ) {}

  /**
   * Validates that required parameters (doorId and studioId) are present
   * @param doorId - The door ID to validate (optional)
   * @param studioId - The studio ID to validate (optional)
   * @param userId - The user ID (for logging context)
   * @returns Error response if validation fails, null if valid
   */
  validateRequiredParameters(
    doorId: string | undefined,
    studioId: string | undefined,
    userId: string,
  ): UnlockDoorResponseWithHttpStatus | null {
    if (!doorId || !studioId) {
      this.loggerService.warn(
        this.logger,
        `Missing required parameters for door unlock. userId: ${userId}, studioId: ${studioId || 'missing'}, doorId: ${doorId || 'missing'}`,
        {
          transactionName: 'DoorAccess - missing parameters',
          context: {
            unlock: {
              userId,
              studioId: studioId || 'missing',
              doorId: doorId || 'missing',
              endpoint: 'door-open',
            },
          },
        },
      );

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        !doorId
          ? 'door_id is required in body'
          : 'studio_id is required',
      );
    }

    return null;
  }

  /**
   * Validates that door access is configured for the studio and that the doorId (if provided) belongs to the studio
   * @param studio - The studio object
   * @param params - Unlock door parameters containing userId, studioId, doorId, and coordinates
   * @returns Error response if not configured or doorId is invalid, null if valid
   */
  validateQRCode(
    studio: StudioWithDoorAccess,
    params: UnlockDoorParams,
  ): UnlockDoorResponseWithHttpStatus | null {
    const { userId, studioId, doorId, coordinates } = params;

    if (!coordinates || coordinates.latitude == null || coordinates.longitude == null) {
      this.loggerService.error(
        this.logger,
        `Coordinates are required for door unlock request. userId: ${userId}, studioId: ${studioId}, doorId: ${doorId}`,
        {
          transactionName: 'DoorAccess - coordinates required',
          context: {
            unlock: { userId, studioId, doorId },
          },
        },
      );
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.invalid_qr,
        'That code isn\'t valid for this studio. Please try again using the QR by the entrance.',
      );
    }

    // Check if doorId (if provided) belongs to the studio
    if (doorId && (!studio.verkadaDoorIds || !studio.verkadaDoorIds.includes(doorId))) {
      this.loggerService.error(
        this.logger,
        `Invalid QR code - door id ${doorId} not found in studio.verkadaDoorIds for studio id - ${studioId}, studioName: ${studio.name}. User ID: ${userId}.`,
        {
          transactionName: 'DoorAccess - invalid QR code',
          context: {
            unlock: {
              userId,
              studioId,
              doorId,
              studioName: studio.name,
            },
          },
        },
      );

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.invalid_qr,
        'That code isn\'t valid for this studio. Please try again using the QR by the entrance.',
      );
    }

    return null;
  }

  /**
   * Validates that the user's booking studio matches the requested studio.
   * Returns an error if:
   * - The user has bookings at a different studio than the one they're trying to unlock, OR
   * - The studio is in Member Access mode, user doesn't have All-Access, and requested studio is not their Home Studio
   *
   * @param user - The user object (already fetched)
   * @param studio - The studio object with timezone and door IDs information
   * @param bookingsToday - Array of bookings already fetched
   * @returns Error response if booking studio doesn't match requested studio, null if valid
   */
  async validateWrongStudio(
    user: any,
    studio: StudioWithDoorAccess,
    bookingsToday: any[],
  ): Promise<UnlockDoorResponseWithHttpStatus | null> {
    // Note: Subscription existence is already validated in fetchUser
    // This method assumes user.subscription exists
    const userSubscription = user.subscription;

    // Defensive check (should never happen, but protects against edge cases)
    if (!userSubscription) {
      this.loggerService.error(
        this.logger,
        `Unexpected: user.subscription is null in validateWrongStudio. userId: ${user.id}, requestedStudioId: ${studio.id}`,
        {
          transactionName: 'DoorAccess - unexpected null subscription',
          context: {
            unlock: {
              userId: user.id,
              requestedStudioId: studio.id,
            },
          },
        },
      );
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        'You do not have an active membership. Please contact support for assistance.',
      );
    }

    // Defensive subscription status check for canceled/scheduled_cancel
    const subscriptionStatus = userSubscription.status as SubscriptionStatus;
    const invalidStatuses = [
      SubscriptionStatus.CANCELED,
      SubscriptionStatus.PAUSED,
      SubscriptionStatus.FUTURE,
    ];
    if (invalidStatuses.includes(subscriptionStatus)) {
      this.loggerService.warn(
        this.logger,
        `User with ${subscriptionStatus} subscription trying to unlock door. userId: ${user.id}, requestedStudioId: ${studio.id}, subscriptionStatus: ${subscriptionStatus}`,
        {
          transactionName: 'DoorAccess - invalid subscription status',
          context: {
            unlock: {
              userId: user.id,
              requestedStudioId: studio.id,
              subscriptionStatus,
            },
          },
        },
      );

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        'You do not have an active membership. Please contact support for assistance.',
      );
    }

    const homeStudioId = userSubscription.studio_id;
    const accessControlType =
      studio.doorAccessSettings?.accessControlType ??
      AccessControlType.BOOKING_CONTROL_ACCESS;

    // Filter bookings to the requested studio
    const bookingsAtRequestedStudio = bookingsToday.filter(
      (booking) => booking.studio_id === studio.id,
    );

    // If studio is booking-control: require a booking at this studio (trumps all-access)
    if (accessControlType === AccessControlType.BOOKING_CONTROL_ACCESS) {
      if (bookingsAtRequestedStudio.length === 0) {
        const hasAnyBooking = bookingsToday.length > 0;
        const bookingStudioId = hasAnyBooking ? bookingsToday[0].studio_id : undefined;
        let bookingStudioName: string | undefined;
        if (bookingStudioId) {
          bookingStudioName = (
            await this.prismaService.homeStudio.findUnique({
              where: { id: bookingStudioId },
              select: { name: true },
            })
          )?.name;
        }

        const studioName =
          bookingStudioName ||
          userSubscription.studio?.name ||
          'your home studio';

        this.loggerService.warn(
          this.logger,
          `User trying to unlock door at wrong studio (booking-control). userId: ${user.id}, requestedStudioId: ${studio.id}, homeStudioId: ${homeStudioId}, bookingStudioId: ${bookingStudioId}`,
          {
            transactionName: 'DoorAccess - wrong studio (booking control)',
            context: {
              unlock: {
                userId: user.id,
                requestedStudioId: studio.id,
                homeStudioId,
                bookingStudioId,
                hasAllAccess: !!userSubscription.all_access,
              },
            },
          },
        );

        if (hasAnyBooking) {
          return mapStatusToResponse(
            DoorUnlockStatusResponseType.wrong_studio,
            `Your upcoming class is at ${studioName}.`,
          );
        } else {
          return mapStatusToResponse(
            DoorUnlockStatusResponseType.no_booking_today);
        }
      }
      // Has a booking at this studio -> pass
      return null;
    }

    // Member-access flow
    if (homeStudioId === studio.id) {
      return null; // Validation passed - user's home studio matches the requested studio
    }

    const hasAllAccess = !!userSubscription.all_access;
    if (hasAllAccess) {
      return null; // Validation passed - user has all access Subscription
    }

    // User is at the wrong studio - determine error message
    // If user has bookings, use the booking studio name; otherwise use home studio name
    let studioName: string;
    let bookingStudioId: string | undefined;
    
    if (bookingsToday.length > 0) {
      // User has bookings - fetch the studio name from their actual bookings
      const bookingStudio = await this.prismaService.homeStudio.findUnique({
        where: { id: bookingsToday[0].studio_id },
        select: { name: true },
      });
      studioName = bookingStudio?.name || 'your booked studio';
      bookingStudioId = bookingsToday[0].studio_id;
    } else {
      // No bookings - use home studio name from subscription
      studioName = userSubscription.studio?.name || 'your home studio';
    }

    this.loggerService.warn(
      this.logger,
      `User trying to unlock door at wrong studio. userId: ${user.id}, requestedStudioId: ${studio.id}, homeStudioId: ${homeStudioId}, bookingStudioId: ${bookingStudioId}`,
      {
        transactionName: 'DoorAccess - wrong studio',
        context: {
          unlock: {
            userId: user.id,
            requestedStudioId: studio.id,
            homeStudioId,
            bookingStudioId,
            hasAllAccess: false,
          },
        },
      },
    );

    return mapStatusToResponse(
      DoorUnlockStatusResponseType.wrong_studio,
      `Your upcoming class is at ${studioName}.`,
    );
  }

  /**
   * Validates that the user has bookings today for booking-based access
   * Filters out bookings that have already ended (past bookings) to ensure only valid bookings are considered
   * @param bookingsToday - Array of bookings for today (already fetched)
   * @param user - The user object (already fetched)
   * @param studio - The studio object with access settings
   * @returns Error response if no valid bookings found today, null if valid
   */
  validateNoBookingToday(
    bookingsToday: any[],
    user: any,
    studio: StudioWithDoorAccess,
  ): UnlockDoorResponseWithHttpStatus | null {
    // Filter out bookings that have already ended
    // This ensures we only count bookings that haven't passed yet
    const bookingsHelper = new BookingsHelper(this.bookingService);
    const { nowUtc: currentTimeUtc } = getTodayDateRangeInUtc(studio.timezone);

    const validBookings = bookingsToday.filter((booking) => {
      try {
        const bookingEndUtc = bookingsHelper.calculateBookingEndTime(
          booking.date,
          booking.class.end_time,
          studio.timezone,
        );

        // Only include bookings that haven't ended yet
        return currentTimeUtc <= bookingEndUtc;
      } catch (error) {
        // Skip bookings with invalid end time calculation
        return false;
      }
    });

    // Scenario - No valid bookings today check (no bookings or all bookings have ended)
    if (validBookings.length === 0) {
      this.loggerService.warn(
        this.logger,
        `No valid bookings found for today. userId: ${user.id}, studioId: ${studio.id}. Total bookings today: ${bookingsToday.length}`,
        {
          transactionName: 'DoorAccess - no booking today',
          context: {
            unlock: {
              userId: user.id,
              studioId: studio.id,
              totalBookingsToday: bookingsToday.length,
            },
          },
        },
      );
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.no_booking_today
      );
    }

    // Validation passed - user has valid bookings today (but we'll check if it's the right studio in validateWrongStudio)
    return null;
  }

  /**
   * Validates checkin window for booking-based access
   * Checks for bookings today and validates timing windows (X minutes before start through end of class)
   * @param user - The user object (already fetched)
   * @param studio - The studio object with timezone and access settings
   * @param bookingsToday - Array of bookings already fetched
   * @returns Error response if validation fails, null if valid
   */
  async validateEarlyCheckin(
    user: any,
    studio: StudioWithDoorAccess,
    bookingsToday: any[],
  ): Promise<UnlockDoorResponseWithHttpStatus | null> {

    // Technically this should never happen as we already checked for no bookings today in validateNoBookingToday
    // Defensive checking to avoid any unexpected behavior
    if (bookingsToday.length === 0) {
      this.loggerService.error(this.logger, 'No bookings found for today', {
        transactionName: 'DoorAccess - no booking today',
        context: {
          unlock: { userId: user.id, studioId: studio.id },
        },
      });
      return mapStatusToResponse(DoorUnlockStatusResponseType.no_booking_today);
    }

    // Check if current time is within unlock window for bookings at this studio
    const bookingsHelper = new BookingsHelper(this.bookingService);

    // Filter bookings by studio for error message context
    const bookingsAtStudio = bookingsToday.filter(
      (booking) => booking.studio_id === studio.id,
    );

    const isWithinUnlockWindow = await bookingsHelper.isWithinUnlockWindow(
      studio,
      bookingsAtStudio,
    );

    // Scenario - Early check-in check
    if (!isWithinUnlockWindow) {
      this.loggerService.warn(
        this.logger,
        `User has bookings today but not within unlock window. userId: ${user.id}, studioId: ${studio.id}`,
        {
          transactionName: 'DoorAccess - early check in',
          context: {
            unlock: {
              userId: user.id,
              studioId: studio.id,
              bookingsTodayCount: bookingsAtStudio.length,            },
          },
        },
      );
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.early_check_in
      );
    }

    // Validation passed - user has bookings within the unlock window
    return null;
  }

  /**
   * Validates that user coordinates are within the studio's radius
   * @param coordinates - The user coordinates to validate
   * @param studio - The studio object
   * @param user - The user object (already fetched)
   * @returns Error response if validation fails, null if valid
   */
  async validateUserNotAtStudio(
    coordinates: Coordinates,
    studio: StudioWithDoorAccess,
    user: any,
  ): Promise<UnlockDoorResponseWithHttpStatus | null> {

    // Studio coordinates from lat/long fields
    if (studio.lat === null || studio.long === null) {
      const studioName = studio.name || 'Unknown';
      
      this.loggerService.error(
        this.logger,
        `Studio coordinates not configured for door unlock request. userId: ${user.id}, studioId: ${studio.id}, studioName: ${studioName}`,
        {
          transactionName: 'DoorAccess - studio coordinates not configured',
          context: {
            unlock: {
              userId: user.id,
              studioId: studio.id,
              studioName,
            },
          },
        },
      );

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        `Studio coordinates are not configured for ${studioName}. Please contact support for assistance.`,
      );
    }
    
    const studioCoordinates: Coordinates = {
      latitude: studio.lat,
      longitude: studio.long,
    };
    
    const distance = calculateDistance(coordinates, studioCoordinates);
  
    if (distance > UNLOCK_STUDIO_RADIUS) {
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.not_at_studio
      );
    }

    return null;
  }
}


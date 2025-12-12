import { Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { LoggerService } from 'src/common/lib/logger.service';
import { BookingService } from 'src/booking/booking.service';
import { StudioWithDoorAccess } from '../types/studio-with-door-access.interface';
import { DoorUnlockStatusResponseType } from '../types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from '../types/unlock-door-response.interface';
import { mapStatusToResponse } from './unlock-door-response.helper';
import { AccessControlType } from '@prisma/client';
import {
  getTodayDateRangeInUtc,
  getMinutesFromNowInUtc,
} from 'src/helpers/date-converters';
import { calculateDistance } from './distance.helper';
import { Coordinates } from '../types/unlock-door-params.interface';
import { UNLOCK_STUDIO_RADIUS, UNLOCK_WINDOW_MINUTES_BEFORE_START } from './door-access.constants';
import { BookingsHelper } from './bookings.helper';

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
   * Fetches and validates that the user exists
   * @param userId - The user ID to validate
   * @param studioId - The studio ID (for logging context)
   * @param includeInviter - Whether to include inviter relation (for referral credits)
   * @returns Object with user if found, or error response if not found
   */
  async validateUser(
    userId: string,
    studioId: string,
    includeInviter: boolean = false,
  ): Promise<{ user: any; error?: UnlockDoorResponseWithHttpStatus }> {
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
      include: {
        inviter: includeInviter ? true : undefined,
      },
    });

    if (!user) {
      this.loggerService.error(
        this.logger,
        `User not found for door unlock request. userId: ${userId}, studioId: ${studioId}`,
        {
          transactionName: 'DoorAccess - user not found',
          context: {
            unlock: {
              userId,
              studioId,
            },
          },
        },
      );

      return {
        user: null,
        error: mapStatusToResponse(
          DoorUnlockStatusResponseType.error,
          'User not found',
        ),
      };
    }

    return { user };
  }

  /**
   * Fetches and validates that the studio exists with required relations
   * @param studioId - The studio ID to validate
   * @param userId - The user ID (for logging context)
   * @returns Object with studio if found, or error response if not found
   */
  async validateStudio(
    studioId: string,
    userId: string,
  ): Promise<{
    studio: StudioWithDoorAccess | null;
    error?: UnlockDoorResponseWithHttpStatus;
  }> {
    const studio: StudioWithDoorAccess | null =
      await this.prismaService.homeStudio.findUnique({
        where: { id: studioId },
        include: {
          country: {
            include: {
              door_access_provider: true,
            },
          },
          doorAccessSettings: true,
        },
      });

    if (!studio) {
      this.loggerService.error(
        this.logger,
        `Studio not found for door unlock request. userId: ${userId}, studioId: ${studioId}`,
        {
          transactionName: 'DoorAccess - studio not found',
          context: {
            unlock: {
              userId,
              studioId,
            },
          },
        },
      );

      return {
        studio: null,
        error: mapStatusToResponse(
          DoorUnlockStatusResponseType.error,
          'Studio not found',
        ),
      };
    }

    return { studio };
  }

  /**
   * Validates that door access is configured for the studio and that the doorId (if provided) belongs to the studio
   * @param studio - The studio object
   * @param userId - The user ID (for logging context)
   * @param studioId - The studio ID (for logging context)
   * @param doorId - The door ID from the request (optional)
   * @returns Error response if not configured or doorId is invalid, null if valid
   */
  validateDoorAccessConfigured(
    studio: StudioWithDoorAccess,
    userId: string,
    studioId: string,
    doorId?: string,
  ): UnlockDoorResponseWithHttpStatus | null {
    // Check if door access provider is configured
    if (!studio.country?.door_access_provider) {
      const studioName = studio.name || 'Unknown';
      const countryName = studio.country?.name || 'Unknown';

      this.loggerService.error(
        this.logger,
        `Door access not configured for studio. userId: ${userId}, studioId: ${studioId}, studioName: ${studioName}, countryName: ${countryName}`,
        {
          transactionName: 'DoorAccess - door access not configured',
          context: {
            unlock: {
              userId,
              studioId,
              studioName,
              countryName,
            },
          },
        },
      );

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        `Door access is not configured for ${studioName} (${countryName}). Please contact support for assistance.`,
      );
    }

    // Check if doorId (if provided) belongs to the studio
    if (doorId && !studio.verkadaDoorIds.includes(doorId)) {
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
   * @param userId - The user ID
   * @param studioId - The studio ID from the request (QR code)
   * @param studio - The studio object with timezone and door IDs information
   * @param bookingsToday - Optional array of bookings already fetched (to avoid redundant DB calls)
   * @returns Error response if booking studio doesn't match requested studio, null if valid
   */
  async validateWrongStudio(
    userId: string,
    studioId: string,
    studio: StudioWithDoorAccess,
    bookingsToday?: any[],
  ): Promise<UnlockDoorResponseWithHttpStatus | null> {

    // If membership access, check if user has All-Access or if this is their Home Studio
    if (this.shouldSkipBookingValidation(studio)) {
      // Fetch user's subscription to check All-Access and Home Studio
      const userSubscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: {
          studio: {
            select: { id: true, name: true },
          },
        },
      });

      // If user has no subscription, deny access
      if (!userSubscription) {
        this.loggerService.warn(
          this.logger,
          `User without subscription trying to unlock door at member access studio. userId: ${userId}, requestedStudioId: ${studioId}`,
          {
            transactionName: 'DoorAccess - no subscription (member access)',
            context: {
              unlock: {
                userId,
                requestedStudioId: studioId,
              },
            },
          },
        );

        return mapStatusToResponse(
          DoorUnlockStatusResponseType.error,
          'You do not have an active membership. Please contact support for assistance.',
        );
      }

      // User has subscription - check All-Access and Home Studio
      const hasAllAccess = !!userSubscription.all_access;
      const homeStudioId = userSubscription.studio_id;

      // If user doesn't have All-Access and requested studio is not their Home Studio
      if (!hasAllAccess && homeStudioId !== studioId) {
        const homeStudioName = userSubscription.studio?.name || 'your home studio';

        this.loggerService.warn(
          this.logger,
          `User without All-Access trying to unlock door at non-home studio. userId: ${userId}, requestedStudioId: ${studioId}, homeStudioId: ${homeStudioId}`,
          {
            transactionName: 'DoorAccess - wrong studio (member access)',
            context: {
              unlock: {
                userId,
                requestedStudioId: studioId,
                homeStudioId,
                hasAllAccess,
              },
            },
          },
        );

        return mapStatusToResponse(
          DoorUnlockStatusResponseType.wrong_studio,
          `You are at the wrong location. Your home studio is ${homeStudioName}.`,
        );
      }

      // User has All-Access or is at their Home Studio - validation passed
      return null;
    }

    // Use provided bookings or fetch if not provided
    let allBookingsToday = bookingsToday;
    if (!allBookingsToday) {
      const { todayStartUtc, todayEndUtc } = getTodayDateRangeInUtc(
        studio.timezone,
      );
      allBookingsToday = await this.bookingService.findBookingsByDate(
        userId,
        todayStartUtc,
        todayEndUtc,
        { timezone: studio.timezone },
        // No studio filter to get all bookings
      );
    }

    // Check if any booking's studio matches the requested studio
    const bookingsAtRequestedStudio = allBookingsToday.filter(
      (booking) => booking.studio_id === studioId,
    );

    // If user has bookings at the requested studio, validation passed
    if (bookingsAtRequestedStudio.length > 0) {
      return null;
    }

    // User has no bookings at the requested studio - they're at wrong studio
    // Find the studio name from their actual bookings
    const bookingStudio = allBookingsToday.length > 0
      ? await this.prismaService.homeStudio.findUnique({
          where: { id: allBookingsToday[0].studio_id },
          select: { name: true },
        })
      : null;

    const studioName = bookingStudio?.name || 'your booked studio';

    this.loggerService.warn(
      this.logger,
      `User trying to unlock door at wrong studio. userId: ${userId}, requestedStudioId: ${studioId}, bookingStudioId: ${allBookingsToday[0]?.studio_id}`,
      {
        transactionName: 'DoorAccess - wrong studio',
        context: {
          unlock: {
            userId,
            requestedStudioId: studioId,
            bookingStudioId: allBookingsToday[0]?.studio_id,
          },
        },
      },
    );

    return mapStatusToResponse(
      DoorUnlockStatusResponseType.wrong_studio,
      `You are at the wrong studio. Please check your booking and try again. Your upcoming class is at ${studioName}.`,
    );
  }

  async validateDoorId(
    doorId: string | undefined,
    studio: StudioWithDoorAccess,
    userId: string,
    studioId: string,
  ): Promise<UnlockDoorResponseWithHttpStatus | null> {
    if (doorId && !studio.verkadaDoorIds.includes(doorId)) {
      this.loggerService.error(
        this.logger,
        `Door id ${doorId} not found in studio.verkadaDoorIds for studio id - ${studioId}, studioName: ${studio.name}. User ID: ${userId}.`,
        {
          transactionName:
            'DoorAccess - door id not found in studio.verkadaDoorIds',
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

      // Find the upcoming class's studio name
      const nowUtc = new Date();
      const upcomingBooking = await this.prismaService.booking.findFirst({
        where: {
          user_id: userId,
          deleted_at: null,
          date: {
            gte: nowUtc,
          },
        },
        include: {
          studio: true,
        },
        orderBy: {
          date: 'asc',
        },
      });

      const studioName = upcomingBooking?.studio?.name || studio.name;
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.wrong_studio,
        `Your upcoming class is at ${studioName}`,
      );
    }

    return null;
  }

  /**
   * Checks if booking validation should be skipped based on access control type
   * @param studio - The studio object with door access settings
   * @returns true if booking validation should be skipped (membership access), false otherwise
   */
  private shouldSkipBookingValidation(
    studio: StudioWithDoorAccess,
  ): boolean {
    // If membership access, no booking validation needed
    return (
      studio.doorAccessSettings?.accessControlType ??
      AccessControlType.BOOKING_CONTROL_ACCESS
    ) !== AccessControlType.BOOKING_CONTROL_ACCESS;
  }

  /**
   * Validates that the user has bookings today for booking-based access
   * @param userId - The user ID
   * @param studioId - The studio ID
   * @param studio - The studio object with timezone and access settings
   * @returns Object with error response if no bookings found today, or bookings array if valid
   */
  async validateNoBookingToday(
    userId: string,
    studioId: string,
    studio: StudioWithDoorAccess,
  ): Promise<{ error: UnlockDoorResponseWithHttpStatus | null; bookings: any[] }> {
    // If membership access, no booking validation needed
    if (this.shouldSkipBookingValidation(studio)) {
      return { error: null, bookings: [] };
    }

    // Get today's date range to check if there are any bookings today
    // (needed to distinguish between no bookings vs bookings outside window)
    // Note: We don't filter by studioId here - we want to check all bookings
    // The wrong studio check will be done separately in validateWrongStudio
    const { todayStartUtc, todayEndUtc } = getTodayDateRangeInUtc(
      studio.timezone,
    );
    const bookingsToday = await this.bookingService.findBookingsByDate(
      userId,
      todayStartUtc,
      todayEndUtc,
      { timezone: studio.timezone },
      // Don't pass studioId filter - we want all bookings to check if user has any bookings today
    );

    // Scenario - No bookings today check
    if (bookingsToday.length === 0) {
      this.loggerService.warn(
        this.logger,
        `No bookings found for today. userId: ${userId}, studioId: ${studioId}. User ID: ${userId}.`,
        {
          transactionName: 'DoorAccess - no booking today',
          context: {
            unlock: {
              userId,
              studioId,
            },
          },
        },
      );
      return {
        error: mapStatusToResponse(
          DoorUnlockStatusResponseType.no_booking_today
        ),
        bookings: [],
      };
    }

    // Validation passed - user has bookings today (but we'll check if it's the right studio in validateWrongStudio)
    return { error: null, bookings: bookingsToday };
  }

  /**
   * Validates booking access control for booking-based access
   * Checks for bookings today and validates timing windows (X minutes before start through end of class)
   * @param userId - The user ID
   * @param studioId - The studio ID
   * @param studio - The studio object with timezone and access settings
   * @param bookingsToday - Optional array of bookings already fetched (to avoid redundant DB calls)
   * @returns Error response if validation fails, null if valid
   */
  async validateEarlyCheckIn(
    userId: string,
    studioId: string,
    studio: StudioWithDoorAccess,
    bookingsToday?: any[],
  ): Promise<UnlockDoorResponseWithHttpStatus | null> {
    // If membership access, no booking validation needed
    if (this.shouldSkipBookingValidation(studio)) {
      return null;
    }

    // Use BookingsHelper to find and validate bookings
    // Pass bookingsToday to avoid redundant DB query
    const bookingsHelper = new BookingsHelper(this.bookingService);
    const {
      shouldCheckInClass,
    } = await bookingsHelper.findBookingForUnlock(
      userId,
      studio,
      bookingsToday, // Pass pre-fetched bookings to avoid redundant DB query
    );

    // Filter bookings by studio for error message context
    const bookingsAtStudio = bookingsToday?.filter(
      (booking) => booking.studio_id === studioId,
    ) || [];

    // Scenario - Early check-in check
    if (!shouldCheckInClass) {
      // Check if any booking starts within the unlock window to provide better context
      const unlockWindowFromNowUtc = getMinutesFromNowInUtc(
        studio.timezone,
        UNLOCK_WINDOW_MINUTES_BEFORE_START,
      );
      const hasBookingWithinUnlockWindow = bookingsAtStudio.some((booking) => {
        return booking.date <= unlockWindowFromNowUtc;
      });

      this.loggerService.warn(
        this.logger,
        `User has bookings today but not within unlock window. userId: ${userId}, studioId: ${studioId}, hasBookingWithinUnlockWindow: ${hasBookingWithinUnlockWindow}`,
        {
          transactionName: 'DoorAccess - early check in',
          context: {
            unlock: {
              userId,
              studioId,
              bookingsTodayCount: bookingsAtStudio.length,
              hasBookingWithinUnlockWindow,
            },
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
   * @param userId - The user ID
   * @param studioId - The studio ID
   * @returns Error response if validation fails, null if valid
   */
  async validateUserCoordinates(
    coordinates: Coordinates,
    studio: StudioWithDoorAccess,
  ): Promise<UnlockDoorResponseWithHttpStatus | null> {
    // Studio coordinates from lat/long fields
    if (studio.lat === null || studio.long === null) {
      // Studio doesn't have coordinates configured, skip validation
      return null;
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


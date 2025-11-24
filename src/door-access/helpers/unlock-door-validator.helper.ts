import { Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { LoggerService } from 'src/common/lib/logger.service';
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
import { addMinutes } from 'date-fns';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { UNLOCK_WINDOW_MINUTES_BEFORE_START } from './door-access.constants';

/**
 * Helper class for validating door unlock requests.
 * Encapsulates all validation logic to keep the main service clean and testable.
 */
export class UnlockDoorValidator {

  constructor(
    private readonly prismaService: PrismaService,
    private readonly loggerService: LoggerService,
    private readonly logger: Logger,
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
   * @returns Object with user if found, or error response if not found
   */
  async validateUser(
    userId: string,
    studioId: string,
  ): Promise<{ user: any; error?: UnlockDoorResponseWithHttpStatus }> {
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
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
   * Validates that door access is configured for the studio
   * @param studio - The studio object
   * @param userId - The user ID (for logging context)
   * @param studioId - The studio ID (for logging context)
   * @returns Error response if not configured, null if valid
   */
  validateDoorAccessConfigured(
    studio: StudioWithDoorAccess,
    userId: string,
    studioId: string,
  ): UnlockDoorResponseWithHttpStatus | null {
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

    return null;
  }

  /**
   * Validates that the door ID belongs to the studio
   * @param doorId - The door ID to validate (optional)
   * @param studio - The studio object
   * @param userId - The user ID (for logging context)
   * @param studioId - The studio ID (for logging context)
   * @returns Error response if door ID is invalid, null if valid
   */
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
   * Validates booking access control for booking-based access
   * Checks for bookings today and validates timing windows (X minutes before start through end of class)
   * @param userId - The user ID
   * @param studioId - The studio ID
   * @param studio - The studio object with timezone and access settings
   * @returns Error response if validation fails, null if valid
   */
  async validateBookingAccess(
    userId: string,
    studioId: string,
    studio: StudioWithDoorAccess,
  ): Promise<UnlockDoorResponseWithHttpStatus | null> {
    const doorAccessSettings = studio.doorAccessSettings;
    const accessControlType =
      doorAccessSettings?.accessControlType ||
      AccessControlType.BOOKING_CONTROL_ACCESS;

    // If membership access, no booking validation needed
    if (accessControlType !== AccessControlType.BOOKING_CONTROL_ACCESS) {
      return null;
    }

    // Get today's date range and current time in UTC
    const { todayStartUtc, todayEndUtc, nowUtc } = getTodayDateRangeInUtc(
      studio.timezone,
    );

    // Fetch bookings for today
    const bookingsToday = await this.prismaService.booking.findMany({
      where: {
        user_id: userId,
        studio_id: studioId,
        deleted_at: null,
        date: {
          gte: todayStartUtc,
          lte: todayEndUtc,
        },
      },
      include: {
        class: true,
      },
    });

    // Scenario 1: No bookings today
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
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.no_booking_today
      );
    }

    // Calculate unlock windows for each booking
    // User can unlock: X minutes before start time through end of class
    const validBookings = bookingsToday.filter((booking) => {
      const bookingStartUtc = booking.date;
      const bookingEndUtc = this.calculateBookingEndTime(
        bookingStartUtc,
        booking.class.end_time,
        studio.timezone,
      );

      // Calculate unlock window start time (X minutes before booking start)
      const unlockWindowStartTime = addMinutes(
        bookingStartUtc,
        -UNLOCK_WINDOW_MINUTES_BEFORE_START,
      );

      // Check if current time is within the unlock window
      // Window: X minutes before start <= nowUtc <= end of class
      return (
        nowUtc >= unlockWindowStartTime && nowUtc <= bookingEndUtc
      );
    });

    // Scenario 2: All bookings are in the past (late check-in)
    if (validBookings.length === 0) {
      // Check if all bookings have ended
      const allBookingsEnded = bookingsToday.every((booking) => {
        const bookingEndUtc = this.calculateBookingEndTime(
          booking.date,
          booking.class.end_time,
          studio.timezone,
        );
        return nowUtc > bookingEndUtc;
      });

      if (allBookingsEnded) {
        this.loggerService.warn(
          this.logger,
          `All bookings for today have ended. userId: ${userId}, studioId: ${studioId}, bookingsTodayCount: ${bookingsToday.length}`,
          {
            transactionName: 'DoorAccess - late check in',
            context: {
              unlock: {
                userId,
                studioId,
                bookingsTodayCount: bookingsToday.length,
              },
            },
          },
        );
        return mapStatusToResponse(
          DoorUnlockStatusResponseType.late_check_in,
          `All your bookings for today have passed. You can only unlock the door within ${UNLOCK_WINDOW_MINUTES_BEFORE_START} minutes of your booking time or during your class.`,
        );
      }

      // Scenario 3: Bookings exist but not within unlock window (early check-in)
      // Check if any booking starts within the unlock window to provide better context
      const unlockWindowFromNowUtc = getMinutesFromNowInUtc(
        studio.timezone,
        UNLOCK_WINDOW_MINUTES_BEFORE_START,
      );
      const hasBookingWithinUnlockWindow = bookingsToday.some((booking) => {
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
              bookingsTodayCount: bookingsToday.length,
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
   * Calculates the booking end time in UTC from booking start time and class end time.
   * @param bookingStartUtc - Booking start time in UTC
   * @param endTimeString - Class end time as string (e.g., "10:00") in studio timezone
   * @param timezone - Studio timezone (e.g., 'America/New_York')
   * @returns Booking end time in UTC
   */
  private calculateBookingEndTime(
    bookingStartUtc: Date,
    endTimeString: string,
    timezone: string,
  ): Date {
    // Parse the end time string (format: "HH:mm")
    const [hours, minutes] = endTimeString.split(':').map(Number);

    // Convert booking start time to studio timezone to get the date
    const bookingStartZoned = toZonedTime(bookingStartUtc, timezone);

    // Create end time in studio timezone with the same date as booking start
    const bookingEndZoned = new Date(bookingStartZoned);
    bookingEndZoned.setHours(hours, minutes, 0, 0);

    // Convert back to UTC
    return fromZonedTime(bookingEndZoned, timezone);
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
    userId: string,
    studioId: string,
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
    
    // Default radius: 100 meters (can be configured in doorAccessSettings if needed)
    const radius = 100; // meters
    
    if (distance > radius) {
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.not_at_studio
      );
    }

    return null;
  }
}


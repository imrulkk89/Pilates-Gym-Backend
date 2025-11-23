import { Injectable, Logger } from '@nestjs/common';
import { UserWithDoorAccessProvider } from 'src/users/types';
import { DoorAccessProviderFactory } from './factory/door-access-provider.factory';
import { DoorAccessProvider } from './interfaces/door-access-provider.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import { addMinutes, startOfDay, endOfDay } from 'date-fns';
import { UnlockDoorParams } from './types/unlock-door-params.interface';
import { StudioWithDoorAccess } from './types/studio-with-door-access.interface';
import { AccessControlType } from '@prisma/client';
import { DoorUnlockStatusResponseType } from './types/door-unlock-status-response-type.enum';
import { UnlockDoorResponseWithHttpStatus } from './types/unlock-door-response.interface';
import { LoggerService } from 'src/common/lib/logger.service';
import { mapStatusToResponse } from './helpers/unlock-door-response.helper';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';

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
    const { userId, studioId, doorId } = params;
    // Step 1: Fetch user and studio
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
    });

    // Step 2: Check if user exists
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

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        'User not found',
      );
    }

    // Step 3: Check if studio exists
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

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        'Studio not found',
      );
    }

    // Step 4: Check if studio has door access provider configured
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

    // Step 5: Check if door id is valid for the studio
    if (doorId && !studio.verkadaDoorIds.includes(doorId)) {
      this.loggerService.error(
        this.logger,
        `Door id ${doorId} not found in studio.verkadaDoorIds for studio id - ${studioId}, studioName: ${studio.name}`,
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
      return mapStatusToResponse(
        DoorUnlockStatusResponseType.wrong_studio,
        `Door id ${doorId} not found in studio ${studio.name}. Please contact support for assistance.`,
      );
    }

    // Step 6: Determine access control type
    const doorAccessSettings = studio.doorAccessSettings;
    const accessControlType =
      doorAccessSettings?.accessControlType ||
      AccessControlType.BOOKING_CONTROL_ACCESS;

    if (accessControlType === AccessControlType.BOOKING_CONTROL_ACCESS) {
      // Get current time in studio timezone
      const nowZoned = toZonedTime(new Date(), studio.timezone);
      const todayStartZoned = startOfDay(nowZoned);
      const todayEndZoned = endOfDay(nowZoned);
      const fifteenMinutesFromNowZoned = addMinutes(nowZoned, 15);

      // Convert to UTC for database query (bookings are stored in UTC)
      const todayStartUtc = fromZonedTime(todayStartZoned, studio.timezone);
      const todayEndUtc = fromZonedTime(todayEndZoned, studio.timezone);
      const nowUtc = fromZonedTime(nowZoned, studio.timezone);
      const fifteenMinutesFromNowUtc = fromZonedTime(
        fifteenMinutesFromNowZoned,
        studio.timezone,
      );

      // Scenario 1: Check if user has any bookings today (same day as unlock request)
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

      // If no bookings today, return no_booking_today
      if (bookingsToday.length === 0) {
        this.loggerService.error(
          this.logger,
          `No bookings found for today. userId: ${userId}, studioId: ${studioId}`,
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
          DoorUnlockStatusResponseType.no_booking_today,
          'You have no booking today. You must have a booking to unlock the door.',
        );
      }

      // Scenario 2: Check if all bookings today are in the past (late check-in)
      const allBookingsInPast = bookingsToday.every(
        (booking) => booking.date < nowUtc,
      );

      if (allBookingsInPast) {
        this.loggerService.error(
          this.logger,
          `All bookings for today have passed. userId: ${userId}, studioId: ${studioId}, bookingsTodayCount: ${bookingsToday.length}`,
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
          'All your bookings for today have passed. You can only unlock the door within 15 minutes of your booking time.',
        );
      }

      // Scenario 3: User has bookings today, but check if any are within the 15-minute window
      // Compare UTC dates (booking.date is UTC, nowUtc and fifteenMinutesFromNowUtc are UTC)
      const upcomingBookings = bookingsToday.filter(
        (booking) =>
          booking.date >= nowUtc && booking.date <= fifteenMinutesFromNowUtc,
      );

      // If no bookings within 15 minutes, return early_check_in
      if (upcomingBookings.length === 0) {
        this.loggerService.error(
          this.logger,
          `User has bookings today but not within 15 minutes. userId: ${userId}, studioId: ${studioId}`,
          {
            transactionName: 'DoorAccess - early check in',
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
          DoorUnlockStatusResponseType.early_check_in,
          'You have a booking today, but it is not within the next 15 minutes. Please wait until your booking time to unlock the door.',
        );
      }
    }

    // User has bookings today AND within the 15-minute window - proceed to unlock
    // Step 7: Get the provider instance
    const doorAccessProvider = studio.country?.door_access_provider;
    let provider: DoorAccessProvider;
    try {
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
        DoorUnlockStatusResponseType.network_error,
        `Door access provider '${doorAccessProvider.name}' is not available`,
      );
    }

    // Step 8: Provider-specific validations and unlock
    // The provider will handle its own validations (e.g., Verkada checks for verkada_id)
    try {
      await provider.unlockDoor({
        userId: user.id,
        doorId,
      } as UnlockDoorParams);

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.opened,
        'You can get in now',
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

      // Check for specific error types
      if (error?.message?.includes('not been provisioned')) {
        return mapStatusToResponse(
          DoorUnlockStatusResponseType.error,
          error.message || 'User has not been provisioned for door access',
        );
      }

      // Check if it's a network-related error
      if (
        error?.message?.includes('network') ||
        error?.message?.includes('timeout') ||
        error?.message?.includes('ECONNREFUSED') ||
        error?.status >= 500
      ) {
        return mapStatusToResponse(
          DoorUnlockStatusResponseType.network_error,
          error?.message || 'Network error occurred while unlocking door',
        );
      }

      return mapStatusToResponse(
        DoorUnlockStatusResponseType.error,
        error?.message || 'Failed to unlock door',
      );
    }
  }
}

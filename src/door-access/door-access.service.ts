import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { UserWithDoorAccessProvider } from 'src/users/types';
import { DoorAccessProviderFactory } from './factory/door-access-provider.factory';
import { DoorAccessProvider } from './interfaces/door-access-provider.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import { addMinutes } from 'date-fns';
import * as Sentry from '@sentry/nestjs';
import { UnlockDoorParams } from './types/unlock-door-params.interface';
import { StudioWithDoorAccess } from './types/studio-with-door-access.interface';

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
        this.logger.warn(
          `Provider type '${doorAccessProvider.name}' found in database but not registered in factory for user id - ${user.id}`,
        );
        Sentry.withScope((scope) => {
          scope.setTransactionName('DoorAccess - unregistered provider type');
          scope.setContext('user', {
            id: user.id,
            country_code: user.country?.country_code,
          });
          Sentry.captureException(error);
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
        this.logger.warn(
          `No provider configured for country code '${user.country?.country_code}' for user id - ${user.id}`,
        );
        Sentry.withScope((scope) => {
          scope.setTransactionName('DoorAccess - no provider configured');
          scope.setContext('user', {
            id: user.id,
            country_code: user.country?.country_code,
          });
          Sentry.captureException(error);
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
   * @returns Promise resolving to the result from the door access provider API
   * @throws NotFoundException if user or studio not found
   * @throws BadRequestException if access control validations fail
   */
  async unlockDoor(params: UnlockDoorParams): Promise<any> {
    const { userId, studioId } = params;
    // Step 1: Fetch user and studio
    const user = await this.prismaService.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      this.logger.error(
        `User not found for door unlock request. userId: ${userId}, studioId: ${studioId}`,
      );

      Sentry.withScope((scope) => {
        scope.setTransactionName('DoorAccess - user not found');
        scope.setContext('unlock', {
          userId,
          studioId,
        });
        Sentry.captureMessage('User not found for door unlock request', {
          level: 'error',
        });
      });

      throw new NotFoundException('User not found');
    }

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
      this.logger.error(
        `Studio not found for door unlock request. userId: ${userId}, studioId: ${studioId}`,
      );

      Sentry.withScope((scope) => {
        scope.setTransactionName('DoorAccess - studio not found');
        scope.setContext('unlock', {
          userId,
          studioId,
        });
        Sentry.captureMessage('Studio not found for door unlock request', {
          level: 'error',
        });
      });

      throw new NotFoundException('Studio not found');
    }

    if (!studio.country?.door_access_provider) {
      const studioName = studio.name || 'Unknown';
      const countryName = studio.country?.name || 'Unknown';

      this.logger.warn(
        `Door access not configured for studio. userId: ${userId}, studioId: ${studioId}, studioName: ${studioName}, countryName: ${countryName}`,
      );

      Sentry.withScope((scope) => {
        scope.setTransactionName('DoorAccess - door access not configured');
        scope.setContext('unlock', {
          userId,
          studioId,
          studioName,
          countryName,
        });
        Sentry.captureMessage(
          'Door access is not configured for this studio\'s country',
          {
            level: 'warning',
          },
        );
      });

      throw new BadRequestException(
        `Door access is not configured for ${studioName} (${countryName}). Please contact support for assistance.`,
      );
    }

    // Step 2: General validations - check access control type
    const doorAccessSettings = studio.doorAccessSettings;
    const accessControlType =
      doorAccessSettings?.accessControlType || 'BOOKING_CONTROL_ACCESS';

    if (accessControlType === 'BOOKING_CONTROL_ACCESS') {
      // Check if user has bookings within the next 15 minutes
      const now = new Date();
      const fifteenMinutesFromNow = addMinutes(now, 15);

      const upcomingBookings = await this.prismaService.booking.findMany({
        where: {
          user_id: userId,
          studio_id: studioId,
          deleted_at: null,
          date: {
            gte: now,
            lte: fifteenMinutesFromNow,
          },
        },
        include: {
          class: true,
        },
      });

      if (upcomingBookings.length === 0) {
        this.logger.error(
          `No upcoming bookings found for user id - ${userId}, studioId: ${studioId}`,
        );
        Sentry.withScope((scope) => {
          scope.setTransactionName('DoorAccess - no upcoming bookings');
          scope.setContext('unlock', {
            userId,
            studioId,
          });
          Sentry.captureMessage('No upcoming bookings found for user', {
            level: 'warning',
          });
        });
        throw new BadRequestException(
          'No upcoming bookings found. You must have a booking within the next 15 minutes to unlock the door.',
        );
      }
    }
    // If MEMBERSHIP_ACCESS, proceed to next step

    // Step 3: Find provider type using studio's country door_access_provider
    const doorAccessProvider = studio.country?.door_access_provider;
    if (!doorAccessProvider) {
      throw new BadRequestException(
        'No door access provider configured for this studio\'s country',
      );
    }

    // Step 4: Get the provider instance
    let provider: DoorAccessProvider;
    try {
      provider = this.providerFactory.getProviderByType(doorAccessProvider.name);
    } catch (error) {
      this.logger.warn(
        `Provider type '${doorAccessProvider.name}' not registered in factory for studio id - ${studioId}`,
      );
      Sentry.withScope((scope) => {
        scope.setTransactionName('DoorAccess - unregistered provider type');
        scope.setContext('unlock', {
          userId,
          studioId,
          providerType: doorAccessProvider.name,
        });
        Sentry.captureException(error);
      });
      throw new BadRequestException(
        `Door access provider '${doorAccessProvider.name}' is not available`,
      );
    }

    // Step 5: Provider-specific validations and unlock
    // The provider will handle its own validations (e.g., Verkada checks for verkada_id)
    try {
      const result = await provider.unlockDoor({
        userId: user.id,
        studioId,
      });
      return {
        success: true,
        message: 'Door unlocked successfully',
        data: result,
      };
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('DoorAccess - unlockDoor error');
        scope.setContext('unlock', {
          userId,
          studioId,
          providerType: doorAccessProvider.name,
        });
        Sentry.captureException(error);
      });
      throw new BadRequestException(
        `Failed to unlock door: ${error.message || 'Unknown error'}`,
      );
    }
  }
}

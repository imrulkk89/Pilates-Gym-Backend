import { Injectable, Logger } from '@nestjs/common';
import { UserWithDoorAccessProvider } from 'src/users/types';
import { DoorAccessProviderFactory } from './factory/door-access-provider.factory';
import { DoorAccessProvider } from './interfaces/door-access-provider.interface';
import * as Sentry from '@sentry/nestjs';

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

  constructor(private readonly providerFactory: DoorAccessProviderFactory) {}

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
}

import { Injectable } from '@nestjs/common';
import { UserWithDoorAccessProvider } from 'src/users/types';
import { DoorAccessProviderType } from '@prisma/client';
import { VerkadaService } from 'src/verkada/verkada.service';
import { DoorAccessProvider } from '../interfaces/door-access-provider.interface';
import * as Sentry from '@sentry/nestjs';

/**
 * VerkadaProvider implements the DoorAccessProvider interface by delegating to VerkadaService.
 * This adapter pattern allows VerkadaService to be reused while conforming to the common interface.
 */
@Injectable()
export class VerkadaProvider implements DoorAccessProvider {
  constructor(private readonly verkadaService: VerkadaService) {}

  /**
   * Authenticates with Verkada API and returns a valid token.
   * @param apiRegion - Region from config (e.g., 'api.au', 'api.us')
   * @returns The authentication token
   */
  async authenticate(apiRegion?: string): Promise<string> {
    if (!apiRegion) {
      throw new Error('apiRegion is required for Verkada authentication');
    }
    return await this.verkadaService.getValidToken(apiRegion);
  }

  /**
   * Provisions a user in Verkada by creating a member (if needed) and adding them to the access group.
   * Updates verkada_id in user record after successful member creation.
   * @param user - User object with country and door_access_provider relation
   * @returns Promise that resolves to:
   *   - `true` when access was successfully granted
   *   - `false` when the provider is not VERKADA (no action taken)
   * @throws Error when provisioning fails
   */
  async provisionUser(user: UserWithDoorAccessProvider): Promise<boolean> {
    const doorAccessProvider = user.country?.door_access_provider;
    if (!doorAccessProvider) {
      throw new Error(`No door access provider found for country - ${user.country?.name || '-'} for user id - ${user.id}`);
    }

    // Only proceed if Verkada is the door access provider
    if (doorAccessProvider?.name !== DoorAccessProviderType.VERKADA) {
      return false;
    }

    try {
      return await this.verkadaService.setupVerkadaUserAccess(user);
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Verkada - provisionUser error');
        Sentry.captureException(error);
      });
      throw error;
    }
  }

  /**
   * Revokes a user's door access by removing them from the access group.
   * Note: This implementation removes the user from the access group but doesn't delete the member.
   * @param user - User object with country and door_access_provider relation
   * @returns Promise that resolves to:
   *   - `true` when access was successfully revoked
   *   - `false` when the provider is not VERKADA (no action taken)
   * @throws Error when revocation fails
   */
  async revokeUser(user: UserWithDoorAccessProvider): Promise<boolean> {
    const doorAccessProvider = user.country?.door_access_provider;
    if (!doorAccessProvider) {
      throw new Error(`No door access provider found for country - ${user.country?.name || '-'} for user id - ${user.id}`);
    }

    // Only proceed if Verkada is the door access provider
    if (doorAccessProvider?.name !== DoorAccessProviderType.VERKADA) {
      return false;
    }

    if (!user.verkada_id) {
      // User doesn't have a Verkada ID, so there's nothing to revoke
      return true;
    }

    try {
      const config = doorAccessProvider.config as Record<string, any> | null;
      const groupId = config?.['group_id'];
      const configRegion = config?.['api_region'];
      const apiRegion =
        configRegion || `api.${user.country?.country_code?.toLowerCase()}`;

      if (!groupId) {
        const error = new Error(
          `No group ID found for Verkada access provider for user id - ${user.id} in country - ${user.country?.name || '-'}`,
        );
        Sentry.withScope((scope) => {
          scope.setTransactionName('Verkada - revokeUser error');
          Sentry.captureException(error);
        });
        throw error;
      }

      if (!apiRegion) {
        throw new Error(`Unable to determine API region for user ID: ${user.id}`);
      }

      // Remove user from access group
      await this.verkadaService.removeUserFromAccessGroup(groupId, user.id, apiRegion);
      return true;
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Verkada - revokeUser error');
        Sentry.captureException(error);
      });
      throw error;
    }
  }
}

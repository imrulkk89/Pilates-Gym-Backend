import { Injectable, Logger } from '@nestjs/common';
import { UserWithDoorAccessProvider } from 'src/users/types';
import { DoorAccessProviderType } from '@prisma/client';
import { VerkadaService } from 'src/verkada/verkada.service';
import { DoorAccessProvider } from '../interfaces/door-access-provider.interface';
import { UnlockDoorRequestParams } from '../types/unlock-door-params.interface';
import { LoggerService } from 'src/common/lib/logger.service';

/**
 * VerkadaProvider implements the DoorAccessProvider interface by delegating to VerkadaService.
 * This adapter pattern allows VerkadaService to be reused while conforming to the common interface.
 */
@Injectable()
export class VerkadaProvider implements DoorAccessProvider {
  private readonly logger = new Logger(VerkadaProvider.name);

  constructor(
    private readonly verkadaService: VerkadaService,
    private readonly loggerService: LoggerService,
  ) {}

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
      throw new Error(
        `No door access provider found for country - ${user.country?.name || '-'} for user id - ${user.id}`,
      );
    }

    // Only proceed if Verkada is the door access provider
    if (doorAccessProvider?.name !== DoorAccessProviderType.VERKADA) {
      return false;
    }

    try {
      const verkadaId = await this.verkadaService.setupVerkadaUserAccess(user);
      return !!verkadaId;
    } catch (error) {
      this.loggerService.exception(this.logger, error, {
        transactionName: 'Verkada - provisionUser error',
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
      throw new Error(
        `No door access provider found for country - ${user.country?.name || '-'} for user id - ${user.id}`,
      );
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

      if (!groupId) {
        const error = new Error(
          `No group ID found for Verkada access provider for user id - ${user.id} in country - ${user.country?.name || '-'}`,
        );
        this.loggerService.exception(this.logger, error, {
          transactionName: 'Verkada - revokeUser error',
        });
        throw error;
      }

      // Remove user from access group
      await this.verkadaService.removeUserFromAccessGroup(groupId, user.id);
      return true;
    } catch (error) {
      this.loggerService.exception(this.logger, error, {
        transactionName: 'Verkada - revokeUser error',
      });
      throw error;
    }
  }

  /**
   * Updates the Verkada member email using external_id lookup.
   * Unlike revoke, this does not require a local verkada_id because the upstream
   * member is resolved by Pronto user id (external_id).
   *
   * @param user - User object with country and door_access_provider relation
   * @param newEmail - New email to set on the Verkada member
   * @returns Promise resolving to true if successful, false if provider doesn't handle this user
   * @throws Error when update fails
   */
  async updateMemberEmail(
    user: UserWithDoorAccessProvider,
    newEmail: string,
  ): Promise<boolean> {
    const doorAccessProvider = user.country?.door_access_provider;
    if (!doorAccessProvider) {
      throw new Error(
        `No door access provider found for country - ${user.country?.name || '-'} for user id - ${user.id}`,
      );
    }

    if (doorAccessProvider?.name !== DoorAccessProviderType.VERKADA) {
      return false;
    }

    try {
      await this.verkadaService.updateVerkadaMember(user.id, {
        email: newEmail,
      });
      return true;
    } catch (error) {
      this.loggerService.exception(this.logger, error, {
        transactionName: 'Verkada - updateMemberEmail error',
      });
      throw error;
    }
  }

  /**
   * Unlocks a door via Verkada API.
   * Performs Verkada-specific validations before calling the unlock API.
   *
   * @param params - Unlock door parameters
   * @returns Promise resolving to the result from Verkada API
   * @throws Error if unlock fails (errors are logged by the calling service layer)
   */
  async unlockDoor(params: UnlockDoorRequestParams): Promise<any> {
    return await this.verkadaService.unlockDoor(params);
  }
}

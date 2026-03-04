import { UserWithDoorAccessProvider } from 'src/users/types';
import { UnlockDoorRequestParams } from '../types/unlock-door-params.interface';

/**
 * Minimal contract for door access providers.
 * All providers must implement these core operations.
 */
export interface DoorAccessProvider {
  /**
   * Provisions a user in the door access system.
   * This may involve creating a user account, adding them to access groups, etc.
   * @param user - User object with country and door_access_provider relation
   * @returns Promise resolving to true if successful, false if provider doesn't handle this user
   * @throws Error if provisioning fails
   */
  provisionUser(user: UserWithDoorAccessProvider): Promise<boolean>;

  /**
   * Revokes a user's door access.
   * This may involve removing them from access groups, deactivating their account, etc.
   * @param user - User object with country and door_access_provider relation
   * @returns Promise resolving to true if successful, false if provider doesn't handle this user
   * @throws Error if revocation fails
   */
  revokeUser(user: UserWithDoorAccessProvider): Promise<boolean>;

  /**
   * Updates a member email in the provider, if supported by the provider.
   * @param user - User object with country and door_access_provider relation
   * @param newEmail - New email to set in the provider
   * @returns Promise resolving to true if successful, false if provider doesn't handle this user
   * @throws Error if update fails
   */
  updateMemberEmail?(
    user: UserWithDoorAccessProvider,
    newEmail: string,
  ): Promise<boolean>;

  /**
   * Unlocks a door for a user.
   * @param params - Unlock door parameters containing userId and studioId
   * @returns Promise resolving to the result from the door access provider API
   * @throws Error if unlock fails
   */
  unlockDoor(params: UnlockDoorRequestParams): Promise<any>;
}

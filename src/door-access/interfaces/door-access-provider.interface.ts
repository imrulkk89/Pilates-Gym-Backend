import { UserWithDoorAccessProvider } from 'src/users/types';

/**
 * Minimal contract for door access providers.
 * All providers must implement these three core operations.
 */
export interface DoorAccessProvider {
  /**
   * Authenticates with the provider's API and returns a valid token.
   * This is typically called internally by the provider when needed.
   * @param apiRegion - Optional region identifier for multi-region providers
   * @returns Promise resolving to an authentication token
   */
  authenticate(apiRegion?: string): Promise<string>;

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
}


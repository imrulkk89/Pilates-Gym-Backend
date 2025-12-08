import { ActivityType } from 'src/activity/types/activityTypes';
import { DoorAccessProviderType } from '@prisma/client';

/**
 * Maps door access provider name and success status to ActivityType enum
 * @param providerName - The provider name (e.g., 'KISI', 'VERKADA')
 * @param isSuccess - Whether the unlock was successful
 * @returns ActivityType enum value
 */
export function mapProviderToActivityType(
  providerName: string,
  isSuccess: boolean,
): ActivityType {
  if (providerName === DoorAccessProviderType.KISI) {
    return isSuccess
      ? ActivityType.LOCK_UNLOCK_SUCCESS
      : ActivityType.LOCK_UNLOCK_FAILURE;
  } else if (providerName === DoorAccessProviderType.VERKADA) {
    return isSuccess
      ? ActivityType.VERKADA_DOOR_ACCESS_SUCCESS
      : ActivityType.VERKADA_DOOR_ACCESS_FAILURE;
  } else {
    // Default to generic lock unlock for unknown providers
    return isSuccess
      ? ActivityType.LOCK_UNLOCK_SUCCESS
      : ActivityType.LOCK_UNLOCK_FAILURE;
  }
}


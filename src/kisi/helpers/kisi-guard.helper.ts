import { DoorAccessProviderType } from '@prisma/client';

/**
 * Helper function to guard KisiService method calls that return void.
 * Only executes the callback if Kisi is the door access provider for the user's country.
 *
 * @param user - User object with country and door_access_provider relation (or null/undefined)
 * @param callback - Function to execute if Kisi is the provider
 */
export async function withRegionalKisiGuard(
  user: any,
  callback: (countryCode: string) => Promise<void>,
): Promise<void> {
  // If no user provided, don't execute (for methods without user context)
  if (!user) {
    return;
  }

  const doorAccessProvider = user.country?.door_access_provider;
  const countryCode = user?.country?.country_code ?? 'AU';

  if (doorAccessProvider?.name === DoorAccessProviderType.KISI) {
    await callback(countryCode);
  }
}

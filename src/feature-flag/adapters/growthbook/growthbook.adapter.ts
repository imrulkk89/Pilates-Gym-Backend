import { GrowthBook } from '@growthbook/growthbook';
import { Injectable, Scope } from '@nestjs/common';
import { IFeatureFlag } from '../../interfaces/feature-flag.interface';
import { GrowthBookClientService } from './growthbook-client.service';

/**
 * Request-scoped GrowthBook adapter that uses a singleton client.
 * Each request gets its own scoped instance with pre-loaded features and isolated attributes.
 *
 * CRITICAL: This must be request-scoped to avoid concurrent requests
 * overwriting each other's user attributes.
 *
 * Performance: Features are loaded once at app startup and refreshed in background,
 * eliminating per-request network calls.
 */
@Injectable({ scope: Scope.REQUEST })
export class GrowthbookAdapter implements IFeatureFlag {
  private gb: GrowthBook;

  constructor(private readonly clientService: GrowthBookClientService) {
    // Create a scoped instance with pre-loaded features (no network call)
    this.gb = this.clientService.createScopedInstance();
  }

  getGrowthBookInstance(): Promise<GrowthBook> {
    return Promise.resolve(this.gb);
  }

  isFeatureEnabled(featureKey: string, defaultValue = false): Promise<boolean> {
    // Use getFeatureValue to properly respect defaultValue when feature doesn't exist
    return Promise.resolve(
      this.gb.getFeatureValue<boolean>(featureKey, defaultValue),
    );
  }

  getValue<T>(flagKey: string, defaultValue: T) {
    return Promise.resolve(this.gb.getFeatureValue<T>(flagKey, defaultValue));
  }

  setAttributes(attributes: Record<string, any>): Promise<void> {
    void this.gb.setAttributes(attributes);
    return Promise.resolve();
  }
}

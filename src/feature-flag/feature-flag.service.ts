import { WidenPrimitives } from '@growthbook/growthbook';
import { Inject, Injectable, Scope } from '@nestjs/common';
import { FEATURE_FLAG } from './constants';
import { IFeatureFlag } from './interfaces/feature-flag.interface';

/**
 * Request-scoped service to prevent race conditions.
 * Each request gets its own instance with isolated GrowthBook state.
 */
@Injectable({ scope: Scope.REQUEST })
export class FeatureFlagService implements IFeatureFlag {
    constructor(@Inject(FEATURE_FLAG) private readonly featureFlag: IFeatureFlag) {}

    async isFeatureEnabled(featureKey: string, defaultValue?: boolean): Promise<boolean> {
        return this.featureFlag.isFeatureEnabled(featureKey, defaultValue);
    }

    async getValue<T>(flagKey: string, defaultValue: T): Promise<WidenPrimitives<T>> {
        return this.featureFlag.getValue(flagKey, defaultValue);
    }

    async setAttributes(attributes: Record<string, any>): Promise<void> {
        return this.featureFlag.setAttributes(attributes);
    }
}

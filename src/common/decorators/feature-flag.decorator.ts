import { SetMetadata, UseGuards, applyDecorators } from '@nestjs/common';
import {
  FEATURE_FLAG_KEY,
  FeatureFlagGuard,
  FeatureFlagMetadata,
} from '../../feature-flag/guards/feature-flag.guard';

/**
 * Guard-based feature flag decorator that uses NestJS Guards for cleaner implementation.
 * This decorator automatically extracts user attributes from the request and evaluates
 * feature flags based on GrowthBook targeting rules.
 * 
 * The guard automatically queries the database to enrich user attributes (status, subscription, credits, etc.)
 * You can also provide a custom extractor with full database access via PrismaService.
 *
 * @example
 * // Simple usage (automatic DB query for user attributes)
 * @FeatureFlag({
 *   flagKey: 'newFeature',
 *   defaultValue: false,
 *   blockWith: '404'
 * })
 *
 * @example
 * // With custom attribute extraction (with database access)
 * @FeatureFlag({
 *   flagKey: 'premiumFeature',
 *   defaultValue: false,
 *   blockWith: '403',
 *   extractAttributes: async (request, prisma) => {
 *     const user = await prisma.user.findUnique({
 *       where: { id: request.user.sub },
 *       include: { subscription: true, Booking: true }
 *     });
 *     return {
 *       userId: request.user.sub,
 *       hasActiveSubscription: user?.subscription?.status === 'active',
 *       totalBookings: user?.Booking?.length || 0,
 *       country: request.headers['x-country']
 *     };
 *   }
 * })
 */
export function FeatureFlag(options: FeatureFlagMetadata) {
  return applyDecorators(
    SetMetadata(FEATURE_FLAG_KEY, options),
    UseGuards(FeatureFlagGuard),
  );
}

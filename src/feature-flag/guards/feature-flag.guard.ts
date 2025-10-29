import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Scope,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { SubscriptionStatus } from '../../subscriptions/types/subscriptionStatus';
import { FeatureFlagService } from '../feature-flag.service';

export const FEATURE_FLAG_KEY = 'feature_flag';

export interface FeatureFlagMetadata {
  flagKey: string;
  defaultValue?: boolean;
  blockWith?: '403' | '404';
  extractAttributes?: (
    request: any,
    prisma: PrismaService,
  ) => Promise<Record<string, any>>; // Custom attribute extractor with DB access
}

/**
 * Request-scoped guard to prevent race conditions.
 * Each request gets its own guard instance with isolated FeatureFlagService.
 */
@Injectable({ scope: Scope.REQUEST })
export class FeatureFlagGuard implements CanActivate {
  private readonly logger = new Logger(FeatureFlagGuard.name);

  constructor(
    private reflector: Reflector,
    private featureFlagService: FeatureFlagService,
    private prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const metadata = this.reflector.get<FeatureFlagMetadata>(
      FEATURE_FLAG_KEY,
      context.getHandler(),
    );

    if (!metadata) {
      return true; // No feature flag metadata, allow access
    }

    const request = context.switchToHttp().getRequest();

    // Extract attributes dynamically (can now query database)
    const attributes = await this.extractAttributes(request, metadata);

    let isEnabled: boolean;

    try {
      // Set attributes on GrowthBook instance
      await this.featureFlagService.setAttributes(attributes);

      // Check if feature is enabled
      isEnabled = await this.featureFlagService.isFeatureEnabled(
        metadata.flagKey,
        metadata.defaultValue ?? false,
      );
    } catch (error) {
      // Log for internal debugging (server-side only)
      this.logger.warn(
        `Feature flag denied access: Feature "${metadata.flagKey}" is not enabled for this user/context | ` +
          `User: ${request.user?.sub || request.user?.id || 'anonymous'} | ` +
          `Endpoint: ${request.method} ${request.path} | ` +
          `Response: ${metadata.blockWith === '403' ? '403 Forbidden' : '404 Not Found'} | ` +
          `Attributes: ${JSON.stringify(attributes)} | ` +
          `DefaultValue: ${metadata.defaultValue ?? false}`,
      );

      // Fall back to default value on error
      isEnabled = metadata.defaultValue ?? false;
    }

    if (!isEnabled) {
      // Log for internal debugging (server-side only)
      this.logger.warn(
        `Feature flag denied access (flagKey=${metadata.flagKey}, userId=${request.user?.sub || request.user?.id}, path=${request.path}, method=${request.method}, blockWith=${metadata.blockWith})`,
      );

      // Return generic error messages to prevent information disclosure
      if (metadata.blockWith === '403') {
        throw new ForbiddenException(); // Generic: "Forbidden"
      }
      throw new NotFoundException(); // Generic: "Not Found"
    }

    return true;
  }

  private async extractAttributes(
    request: any,
    metadata: FeatureFlagMetadata,
  ): Promise<Record<string, any>> {
    // Use custom extractor if provided (now with DB access)
    if (metadata.extractAttributes) {
      return metadata.extractAttributes(request, this.prisma);
    }

    // Default attribute extraction (basic request-level data)
    const user = request.user || {}; // From JWT (AccessTokenGuard)
    const country = "AU";
    const userAgent = request.headers['user-agent'] || '';
    // Note: Avoid collecting PII (email, IP) unless strictly necessary for targeting

    // Example: Query database for additional user attributes
    let userStatus: string | null = null;
    let hasActiveSubscription = false;
    let userCountry: string | null = null;

    if (user.sub || user.id) {
      try {
        const dbUser = await this.prisma.user.findUnique({
          where: { id: user.sub || user.id },
          select: {
            id: true,
            status: true,
            subscription: {
              select: {
                status: true,
                item: true,
              },
            },
            country: {
              select: {
                name: true,
              },
            },
          },
        });

        if (dbUser) {
          userStatus = dbUser.status;
          hasActiveSubscription = this.isActiveSubscription(
            dbUser.subscription?.status as SubscriptionStatus | undefined,
          );
          userCountry = dbUser.country?.name || country;
        }
      } catch (error) {
        // Fail gracefully if DB query fails
        this.logger.error(
          'Failed to fetch user attributes for feature flag',
          error instanceof Error ? error.stack : String(error),
        );
      }
    }

    return {
      userId: user.sub || user.id, // Stable internal ID (not PII)
      country: userCountry || country, // Prefer server-derived from DB
      userAgent, // Useful for browser/device targeting
      userStatus,
      hasActiveSubscription,
      // PII removed: email, ipAddress
      // Add more non-PII attributes as needed for GrowthBook targeting
    };
  }

  /**
   * Determines if a subscription status should be considered "active" for feature flag targeting.
   * Includes: ACTIVE, IN_TRIAL, FUTURE, NON_RENEWING
   * Excludes: CANCELED, SCHEDULED_CANCEL
   */
  private isActiveSubscription(
    status?: SubscriptionStatus | null,
  ): boolean {
    if (!status) return false;

    return [
      SubscriptionStatus.ACTIVE,
      SubscriptionStatus.IN_TRIAL,
      SubscriptionStatus.FUTURE,
      SubscriptionStatus.NON_RENEWING,
      SubscriptionStatus.PAUSED,
    ].includes(status);
  }
}

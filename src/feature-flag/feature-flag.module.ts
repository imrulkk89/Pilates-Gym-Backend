import { Module, Scope } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { GrowthBookClientService } from './adapters/growthbook/growthbook-client.service';
import { GrowthbookAdapter } from './adapters/growthbook/growthbook.adapter';
import { FEATURE_FLAG } from './constants';
import { FeatureFlagService } from './feature-flag.service';
import { FeatureFlagGuard } from './guards/feature-flag.guard';

/**
 * Feature Flag Module with hybrid scoping strategy.
 *
 * Architecture:
 * - GrowthBookClientService: Singleton that loads features once at startup
 *   and receives real-time updates via Server-Sent Events (SSE), eliminating per-request network calls.
 * - Request-scoped providers: Each request gets isolated instances with pre-loaded features
 *   to prevent race conditions where concurrent requests could overwrite each other's attributes.
 */
@Module({
  imports: [PrismaModule],
  providers: [
    // Singleton: Loads features once and refreshes in background
    GrowthBookClientService,
    {
      provide: FeatureFlagService,
      useClass: FeatureFlagService,
      scope: Scope.REQUEST, // Critical: prevents attribute sharing between requests
    },
    {
      provide: FeatureFlagGuard,
      useClass: FeatureFlagGuard,
      scope: Scope.REQUEST, // Critical: ensures each request gets isolated guard instance
    },
    {
      provide: FEATURE_FLAG,
      useClass: GrowthbookAdapter,
      scope: Scope.REQUEST, // Critical: prevents attribute sharing between requests
    },
  ],
  exports: [FeatureFlagService, FeatureFlagGuard],
})
export class FeatureFlagModule {}

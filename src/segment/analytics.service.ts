import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Analytics } from '@segment/analytics-node';
import * as Sentry from '@sentry/nestjs';

@Injectable()
export class AnalyticsService {
  private analytics: Analytics;
  private isSegmentActivated: boolean;

  constructor(private readonly configService: ConfigService) {
    this.analytics = new Analytics({
      writeKey: configService.get('SEGMENT_WRITE_KEY'),
    });

    // Default to true to prevent turning off on prod, if we forget the ENV update
    this.isSegmentActivated =
      configService.get('USE_SEGMENT', 'true') === 'true';
  }

  async identify(
    userId: string,
    traits: any = {},
    { rethrow = false }: { rethrow?: boolean } = {},
  ) {
    const options = {
      userId,
      traits,
    };

    if (!this.isSegmentActivated) {
      return console.log('Simulating Segment call (Identify):', options);
    }

    try {
      // Identify user with traits
      this.analytics.identify(options);

      return { message: 'Segment: User identify successful.' };
    } catch (error) {
      console.log(error);

      Sentry.withScope((scope) => {
        scope.setTransactionName('Segment: User identify');
        Sentry.captureException(error);
      });

      if (rethrow) {
        throw error;
      }
    }
  }

  async track(
    event: string,
    { userId, anonymousId }: { userId?: string; anonymousId?: string },
    properties: any = {},
  ): Promise<any> {
    const options: any = {
      event,
      properties,
    };

    if (userId) options.userId = userId;
    if (anonymousId) options.anonymousId = anonymousId;

    if (!this.isSegmentActivated) {
      return console.log('Simulating Segment call (Track):', options);
    }

    try {
      // Track some metric
      this.analytics.track(options);

      return { message: 'Segment: Event tracking successful.' };
    } catch (error) {
      // Log error
      console.log(error);
      Sentry.captureException(error);
    }
  }

  /**
   * Drain the in-memory event queue and await in-flight HTTP requests.
   * Required for short-lived processes (scripts, jobs) that would otherwise
   * exit before the SDK's batched flush fires.
   */
  async closeAndFlush(timeoutMs = 10_000): Promise<void> {
    if (!this.isSegmentActivated) return;

    try {
      await this.analytics.closeAndFlush({ timeout: timeoutMs });
    } catch (error) {
      console.log(error);

      Sentry.withScope((scope) => {
        scope.setTransactionName('Segment: closeAndFlush');
        Sentry.captureException(error);
      });
    }
  }

  async alias(userId: string, previousId: string): Promise<any> {
    const options = {
      userId,
      previousId,
    };

    if (!this.isSegmentActivated) {
      return console.log('Simulating Segment call (Alias):', options);
    }

    try {
      this.analytics.alias(options);

      return { message: 'Segment: User ID Alias successful.' };
    } catch (error) {
      // Log error
      console.log(error);
      Sentry.captureException(error);
    }
  }
}

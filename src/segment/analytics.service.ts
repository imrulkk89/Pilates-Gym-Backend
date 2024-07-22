import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { Analytics } from '@segment/analytics-node';

@Injectable()
export class AnalyticsService {
  private analytics: Analytics;

  constructor(private readonly configService: ConfigService) {
    this.analytics = new Analytics({
      writeKey: configService.get('SEGMENT_WRITE_KEY'),
    });
  }

  async identify(userId: string, traits: any = {}) {
    try {
      // Identify user with traits
      this.analytics.identify({
        userId,
        traits,
      });

      return { message: 'Segment: User identify successful.' };
    } catch (error) {
      // log error
      console.log(error);
      Sentry.captureException(error);
    }
  }

  async track(
    event: string,
    { userId, anonymousId }: { userId?: string; anonymousId?: string },
    properties: any = {},
  ): Promise<any> {
    try {
      // Track some metric
      const options: any = {
        event,
        properties,
      };

      if (userId) options.userId = userId;
      if (anonymousId) options.anonymousId = anonymousId;

      this.analytics.track(options);

      return { message: 'Segment: Event tracking successful.' };
    } catch (error) {
      // Log error
      console.log(error);
      Sentry.captureException(error);
    }
  }

  async alias(userId: string, previousId: string): Promise<any> {
    try {
      this.analytics.alias({
        userId,
        previousId,
      });

      return { message: 'Segment: User ID Alias successful.' };
    } catch (error) {
      // Log error
      console.log(error);
      Sentry.captureException(error);
    }
  }
}

import { Injectable } from '@nestjs/common';
import { PauseContext } from './context/pause-context';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import * as Sentry from '@sentry/nestjs';

@Injectable()
export class UnpauseAnalyticsHandler extends BaseChainHandler<PauseContext> {
  constructor(private readonly analyticsService: AnalyticsService) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo } = context;

    if (pauseInfo.is_admin_action) {
      return context;
    }

    const { subscriptionDetails } = context;
    const userId: string = subscriptionDetails.user_id;
    const isRoaming: boolean = !!subscriptionDetails.all_access;

    try {
      await this.analyticsService.track(
        'UNDO_PAUSE_SUB',
        { userId },
        {
          studio_id: subscriptionDetails.studio_id,
          studio: subscriptionDetails.studio.name,
          plan: subscriptionDetails.chargebee.name,
          plan_cadence: subscriptionDetails.billing_period,
          all_access: isRoaming,
          pause_date: subscriptionDetails.pause_date,
          resume_date: subscriptionDetails.resume_date,
          membership_end_date: subscriptionDetails.end_date,
          membership_start_date: subscriptionDetails.start_date,
          country: subscriptionDetails.user.country.name,
          region_code: subscriptionDetails.user.country.country_code,
          region: subscriptionDetails.user.country.name,
        },
      );

      // Update user-level membership status in Segment identify
      await this.analyticsService.identify(userId, {
        membership_status: SubscriptionStatus.ACTIVE,
      });
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
    }

    return context;
  }
}

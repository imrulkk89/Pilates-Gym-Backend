import { Injectable } from '@nestjs/common';
import { ChainOfResponsibilityStep } from '@webquarx/design-patterns';
import { PauseContext } from './context/pause-context';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class AnalyticsHandler extends ChainOfResponsibilityStep {
  constructor(private readonly analyticsService: AnalyticsService) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { subscriptionDetails } = context;
    const userId: string = subscriptionDetails.user_id;
    const isRoaming: boolean = !!subscriptionDetails.all_access;

    await this.analyticsService.track(
      'PAUSE_SUB',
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
      },
    );

    // Update user-level membership status in Segment identify
    await this.analyticsService.identify(userId, {
      membership_status: SubscriptionStatus.PAUSED,
    });

    return await super.execute(context);
  }
}

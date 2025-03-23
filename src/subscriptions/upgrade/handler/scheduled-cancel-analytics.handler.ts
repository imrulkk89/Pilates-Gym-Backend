import { Injectable } from '@nestjs/common';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';

type AnalyticsOptions = {
  eventName: string;
  properties: any;
};

@Injectable()
export class ScheduledCancelAnalyticsHandler {
  constructor(
    private readonly subscriptionService: SubscriptionsService,
    private readonly analyticsService: AnalyticsService,
    private readonly subscriptionHelpers: SubscriptionHelper,
  ) {}

  @CatchWithSentry(`Scheduled Upgrade Cancel - Analytics error`)
  async execute(userId: string): Promise<void> {
    const analyticsData = await this.getAnalyticsOptions(userId);

    await this.analyticsService.track(
      analyticsData.eventName,
      { userId },
      analyticsData.properties,
    );
  }

  private async getAnalyticsOptions(userId: string): Promise<AnalyticsOptions> {
    const userSubscription: SubscriptionResponseDto =
      await this.subscriptionService.findByUserId(userId);

    const scheduledPlan = userSubscription.scheduled_changes.find(
      (change) => change.old_item !== 'Roaming',
    );

    const allAccess = !!userSubscription.all_access;
    this.subscriptionHelpers.planId = scheduledPlan.new_item;

    const commonProperties: any = {
      all_access: allAccess,
      country: 'Australia',
      membership_start_date: userSubscription.start_date,
      new_plan: scheduledPlan?.new_price_id,
      old_plan: scheduledPlan?.old_price_id,
      plan: this.subscriptionHelpers.planLabel,
      plan_cadence: userSubscription.billing_period,
      renewal_date: userSubscription.next_billing_date,
      studio: userSubscription.studio.name,
      studio_id: userSubscription.studio_id,
      type: 'Upgrade',
      changed_cadence: true,
    };

    return {
      eventName: 'SCHEDULED_CHANGE_CANCELLED',
      properties: commonProperties,
    };
  }
}

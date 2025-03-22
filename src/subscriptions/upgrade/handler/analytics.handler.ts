import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';

type AnalyticsOptions = {
  eventName: string;
  properties: any;
};

@Injectable()
export class AnalyticsHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly subscriptionHelpers: SubscriptionHelper,
  ) {
    super();
  }

  @CatchWithSentry('Upgrade - Analytics error')
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo, userSubscription } = context;

    const userId: string = userSubscription.user_id;

    const analyticsData = this.getAnalyticsOptions(
      subscriptionUpgradeInfo.upgrade_type as PlanUpdateType,
      userSubscription,
    );

    await this.analyticsService.track(
      analyticsData.eventName,
      { userId },
      analyticsData.properties,
    );

    return context;
  }

  protected getAnalyticsOptions(
    action: string,
    userSubscription: SubscriptionResponseDto,
  ): AnalyticsOptions {
    const allAccess = !!userSubscription.all_access;

    const scheduledPlan = userSubscription.scheduled_changes.find(
      (change) => change.old_item !== 'Roaming',
    );

    this.subscriptionHelpers.planId = scheduledPlan.new_item;

    const commonProperties: any = {
      all_access: allAccess,
      country: 'Australia',
      membership_start_date: userSubscription.start_date,
      new_plan: scheduledPlan?.new_price_id,
      old_plan: scheduledPlan?.old_price_id,
      plan: this.subscriptionHelpers.planLabel,
      plan_cadence: scheduledPlan?.chargebee_price.period_unit,
      renewal_date: userSubscription.next_billing_date,
      studio: userSubscription.studio.name,
      studio_id: userSubscription.studio_id,
    };

    return {
      eventName: 'UPGRADE_PLAN',
      properties: commonProperties,
    };
  }
}

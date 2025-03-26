import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { UpgradeSubscriptionDto } from 'src/subscriptions/dto/upgrade-subscription.dto';

export type AnalyticsOptions = {
  eventName: string;
  properties: any;
};

@Injectable()
export class AnalyticsHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    readonly analyticsService: AnalyticsService,
    readonly subscriptionHelpers: SubscriptionHelper,
  ) {
    super();
  }

  @CatchWithSentry('Upgrade - Analytics error', { rethrowError: false })
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo, userSubscription } = context;

    const userId: string = userSubscription.user_id;

    const upgradeAction = this.getUpgradeAction(subscriptionUpgradeInfo);

    const analyticsData = await this.getAnalyticsOptions(
      upgradeAction,
      userSubscription,
      subscriptionUpgradeInfo,
    );

    await this.analyticsService.track(
      analyticsData.eventName,
      { userId },
      analyticsData.properties,
    );

    return context;
  }

  protected getUpgradeAction(
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
  ): string {
    if (subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.SCHEDULED) {
      return PlanUpdateType.SCHEDULED;
    }

    return PlanUpdateType.INSTANT;
  }

  protected async getAnalyticsOptions(
    action: string,
    userSubscription: SubscriptionResponseDto,
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
  ): Promise<AnalyticsOptions> {
    const allAccess = !!userSubscription.all_access;

    let eventName: string = subscriptionUpgradeInfo.is_admin_action
      ? 'ADMIN_PLAN_CHANGED'
      : 'PLAN_CHANGED';

    this.subscriptionHelpers.planId = userSubscription.item;

    const commonProperties: any = {
      all_access: allAccess,
      country: 'Australia',
      membership_start_date: userSubscription.start_date,
      new_plan: '',
      old_plan: '',
      plan: this.subscriptionHelpers.planLabel,
      new_plan_price: 0,
      currency: '',
      plan_cadence: userSubscription.billing_period,
      renewal_date: userSubscription.next_billing_date,
      studio: userSubscription.studio.name,
      studio_id: userSubscription.studio_id,
      type: 'Upgrade',
      changed_cadence: false,
    };

    if (action === PlanUpdateType.SCHEDULED) {
      const scheduledPlan = userSubscription.scheduled_changes.find(
        (change) => change.old_item !== 'Roaming',
      );

      this.subscriptionHelpers.planId = scheduledPlan.new_item;

      eventName = subscriptionUpgradeInfo.is_admin_action
        ? 'ADMIN_PLAN_CHANGE_SCHEDULED'
        : 'PLAN_CHANGE_SCHEDULED';

      const oldPlanPeriod = userSubscription.billing_period;
      const newPlanPeriod = scheduledPlan.chargebee_price.period_unit;

      const scheduledPlanPriceDetail = scheduledPlan?.chargebee_price;

      return {
        eventName,
        properties: {
          ...commonProperties,
          new_plan: scheduledPlan?.new_price_id,
          old_plan: scheduledPlan?.old_price_id,
          plan: this.subscriptionHelpers.planLabel,
          new_plan_price: scheduledPlanPriceDetail?.price
            ? scheduledPlanPriceDetail.price / 100
            : 0,
          currency: scheduledPlanPriceDetail?.currency ?? '',
          plan_cadence: scheduledPlanPriceDetail?.period_unit ?? '',
          changed_cadence: oldPlanPeriod !== newPlanPeriod,
        },
      };
    }

    const oldPriceIds: string[] = subscriptionUpgradeInfo.price_ids;

    const oldPlanPriceId: string = oldPriceIds.find(
      (priceId) => !priceId.includes('Roaming'),
    );

    const newPlanPriceId: string = userSubscription.price_ids.find(
      (priceId) => !priceId.includes('Roaming'),
    );

    const oldPlanPeriod =
      this.subscriptionHelpers.getPlanCadence(oldPlanPriceId);
    const newPlanPeriod =
      this.subscriptionHelpers.getPlanCadence(newPlanPriceId);

    const newPlanPriceDetail =
      await this.subscriptionHelpers.getPlanPriceDetails(newPlanPriceId);

    return {
      eventName,
      properties: {
        ...commonProperties,
        new_plan: newPlanPriceId,
        old_plan: oldPlanPriceId,
        new_plan_price: newPlanPriceDetail?.price
          ? newPlanPriceDetail.price / 100
          : 0,
        currency: newPlanPriceDetail?.currency ?? '',
        changed_cadence: oldPlanPeriod !== newPlanPeriod,
      },
    };
  }
}

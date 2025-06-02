import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { AnalyticsService } from 'src/segment/analytics.service';
import {
  SubscriptionItemDto,
  SubscriptionResponseDto,
} from 'src/subscriptions/dto/response/subscription-response.dto';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { UpgradeSubscriptionDto } from 'src/subscriptions/dto/upgrade-subscription.dto';
import { SegmentEventNames } from 'src/segment/common/events';
import { PriceType } from '@prisma/client';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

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

    // Track free trial conversion event
    if (userSubscription.status === SubscriptionStatus.IN_TRIAL) {
      await this.analyticsService.track(
        SegmentEventNames.FREE_TRIAL_CONVERSION,
        { userId },
        analyticsData.properties,
      );
    }

    // Fire segment identify when plan changes
    if (
      upgradeAction === PlanUpdateType.INSTANT ||
      upgradeAction === PlanUpdateType.FUTURE
    ) {
      const userData: any = {
        plan: userSubscription.chargebee.name,
        membership_status: userSubscription.status,
        all_access: !!userSubscription.all_access,
        home_studio: userSubscription.studio.name,
        home_studio_timezone: userSubscription.studio?.timezone,
        plan_cadence: userSubscription.billing_period,
        renewal_date: userSubscription.next_billing_date,
        renewal_amount: userSubscription.bill_details.nextBill,
      };

      if (userSubscription.status === SubscriptionStatus.IN_TRIAL) {
        userData.currently_free_trial = false;
      }

      await this.analyticsService.identify(userId, userData);
    }

    return context;
  }

  protected getUpgradeAction(
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
  ): string {
    if (subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.SCHEDULED) {
      return PlanUpdateType.SCHEDULED;
    }

    if (subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.FUTURE) {
      return PlanUpdateType.FUTURE;
    }

    return PlanUpdateType.INSTANT;
  }

  protected async getAnalyticsOptions(
    action: string,
    userSubscription: SubscriptionResponseDto,
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
  ): Promise<AnalyticsOptions> {
    const allAccess = !!userSubscription.all_access;
    let isUpgrade = true;

    let eventName: string = subscriptionUpgradeInfo.is_admin_action
      ? SegmentEventNames.ADMIN_PLAN_CHANGED
      : SegmentEventNames.PLAN_CHANGED;

    this.subscriptionHelpers.planId = userSubscription.item;

    const commonProperties: any = {
      all_access: allAccess,
      country: 'Australia',
      membership_start_date: userSubscription.start_date,
      plan_cadence: userSubscription.billing_period,
      renewal_date: userSubscription.next_billing_date,
      studio: userSubscription.studio.name,
      studio_id: userSubscription.studio_id,
    };

    let additionalProperties = {};

    // Scheduled plan data
    if (action === PlanUpdateType.SCHEDULED) {
      eventName = subscriptionUpgradeInfo.is_admin_action
        ? SegmentEventNames.ADMIN_PLAN_CHANGE_SCHEDULED
        : SegmentEventNames.PLAN_CHANGE_SCHEDULED;

      const oldPlanPrice = userSubscription.subscription_items.find(
        (item: SubscriptionItemDto) => item.type === PriceType.PLAN,
      );
      const scheduledPlan = userSubscription.scheduled_changes.find(
        (change) => change.old_item !== 'Roaming',
      );

      this.subscriptionHelpers.planId = scheduledPlan.new_item;

      const oldPlanPeriod = userSubscription.billing_period;
      const newPlanPeriod = scheduledPlan.chargebee_price.period_unit;

      const scheduledPlanPriceDetail = scheduledPlan?.chargebee_price;

      isUpgrade = oldPlanPrice.price.price < scheduledPlanPriceDetail?.price;

      additionalProperties = {
        plan: this.subscriptionHelpers.planLabel,
        new_plan: scheduledPlanPriceDetail?.price_id,
        old_plan: oldPlanPrice?.price.price_id,
        new_plan_price: scheduledPlanPriceDetail?.price
          ? scheduledPlanPriceDetail.price
          : 0,
        currency: scheduledPlanPriceDetail?.currency ?? '',
        plan_cadence: scheduledPlanPriceDetail?.period_unit ?? '',
        changed_cadence: oldPlanPeriod !== newPlanPeriod,
      };
    }

    //Instant plan data
    if (action === PlanUpdateType.INSTANT || action === PlanUpdateType.FUTURE) {
      const oldPlanPrice = await this.subscriptionHelpers.getLastPlan(
        userSubscription.id,
      );

      const newPlanPrice = userSubscription.subscription_items.find(
        (item: SubscriptionItemDto) => item.type === PriceType.PLAN,
      );

      const oldPlanPeriod = this.subscriptionHelpers.getPlanCadence(
        oldPlanPrice.price.price_id,
      );
      const newPlanPeriod = this.subscriptionHelpers.getPlanCadence(
        newPlanPrice.price.price_id,
      );

      isUpgrade = oldPlanPrice.price.price < newPlanPrice?.price?.price;

      additionalProperties = {
        plan: this.subscriptionHelpers.planLabel,
        new_plan: newPlanPrice.price.price_id,
        old_plan: oldPlanPrice.price.price_id,
        new_plan_price: newPlanPrice?.price?.price
          ? newPlanPrice?.price?.price
          : 0,
        currency: newPlanPrice?.price?.currency ?? '',
        changed_cadence: oldPlanPeriod !== newPlanPeriod,
      };
    }

    return {
      eventName,
      properties: {
        ...commonProperties,
        ...additionalProperties,
        type: isUpgrade ? 'Upgrade' : 'Downgrade',
      },
    };
  }
}

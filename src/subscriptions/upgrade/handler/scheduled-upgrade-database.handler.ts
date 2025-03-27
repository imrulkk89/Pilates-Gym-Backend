import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { PriceType } from '@prisma/client';

@Injectable()
export class ScheduledUpgradeDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly subscriptionHelper: SubscriptionHelper,
    private readonly subscriptionService: SubscriptionsService,
  ) {
    super();
  }

  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo, userSubscription } = context;

    const oldPlanIds = {
      item: userSubscription.item,
      price_ids: userSubscription.price_ids,
    };

    const newPlanIds = {
      item: subscriptionUpgradeInfo.item,
      price_ids: subscriptionUpgradeInfo.price_ids,
    };

    const oldPlan: ChargebeePlanPrice =
      await this.subscriptionHelper.getSelectedPlan(oldPlanIds.price_ids);
    const oldPrice = userSubscription.subscription_items.find(
      (item) => item.type === PriceType.PLAN,
    );

    const newPlan: ChargebeePlanPrice =
      await this.subscriptionHelper.getSelectedPlan(newPlanIds.price_ids);
    const newPrice = await this.prismaService.planSetPrice.findFirst({
      where: {
        plan_set_id: userSubscription.studio.plan_set_id,
        price: { price_id: newPlan.price_id },
      },
    });

    await this.prismaService.scheduledSubscriptionChange.create({
      data: {
        old_item: oldPlan.item_id,
        new_item: newPlan.item_id,
        old_price_id: oldPrice.price_id,
        new_price_id: newPrice.price_id,
        effective_date: userSubscription.next_billing_date,
        subscription_id: userSubscription.id,
      },
    });

    context.userSubscription = await this.subscriptionService.findByUserId(
      userSubscription.user_id,
    );

    return context;
  }
}

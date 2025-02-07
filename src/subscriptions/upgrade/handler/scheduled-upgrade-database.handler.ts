import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionUpgradeHelpers } from 'src/helpers/subscription/upgrade/subscription-upgrade.helpers';
import { ChargebeeDetails } from 'src/chargebee/types';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';

@Injectable()
export class ScheduledUpgradeDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly subscriptionUpgradeHelpers: SubscriptionUpgradeHelpers,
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

    const oldPlan: ChargebeeDetails =
      await this.subscriptionUpgradeHelpers.getSelectedPlan(
        oldPlanIds.price_ids,
      );

    const newPlan: ChargebeeDetails =
      await this.subscriptionUpgradeHelpers.getSelectedPlan(
        newPlanIds.price_ids,
      );

    await this.prismaService.scheduledSubscriptionChange.create({
      data: {
        old_item: oldPlan.item_id,
        new_item: newPlan.item_id,
        old_price_id: oldPlan.price_id,
        new_price_id: newPlan.price_id,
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

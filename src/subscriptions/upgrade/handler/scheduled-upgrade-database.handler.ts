import { Inject, Injectable } from '@nestjs/common';
import { PriceType } from '@prisma/client';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { PrismaService } from 'src/prisma/prisma.service';
import { SUBSCRIPTION_REPOSITORY_INTERFACE, SubscriptionRepositoryInterface } from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class ScheduledUpgradeDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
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

    // Handle roaming downgrades, such as when changing to off-peak plan
    const hasPurchasedRoaming = userSubscription.all_access === 'purchased';
    const newPlanIsOffPeak = newPlanIds.price_ids.some((priceId) =>
      priceId.includes('Off-Peak'),
    );

    if (hasPurchasedRoaming && newPlanIsOffPeak) {
      // Create or update scheduled change to remove roaming
      const scheduledRemoveRoaming =
        this.subscriptionHelper.checkRoamingRemoveScheduled(
          userSubscription.scheduled_changes,
        );

      if (scheduledRemoveRoaming) {
        await this.prismaService.scheduledSubscriptionChange.update({
          where: {
            id: scheduledRemoveRoaming.id,
          },
          data: {
            effective_date: userSubscription.next_billing_date,
          },
        });
      } else {
        await this.prismaService.scheduledSubscriptionChange.create({
          data: {
            old_item: 'Roaming',
            new_item: null,
            old_price_id: userSubscription.subscription_items.find(
              (item) => item.type === PriceType.ADDON,
            )?.price_id,
            new_price_id: null,
            effective_date: userSubscription.next_billing_date,
            subscription_id: userSubscription.id,
          },
        });
      }
    }

    if (subscriptionUpgradeInfo?.coupon?.length) {
      await this.subscriptionRepository.updateByUserId(
        userSubscription.user_id,
        {
          coupon: subscriptionUpgradeInfo?.coupon ?? null,
        }
      )
    }

    context.userSubscription = await this.subscriptionService.findByUserId(
      userSubscription.user_id,
    );

    return context;
  }
}

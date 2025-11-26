import { Injectable, Inject } from '@nestjs/common';
import { PriceType } from '@prisma/client';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';

@Injectable()
export class FutureSubscriptionDatabaseUpdateHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly subscriptionHelper: SubscriptionHelper,
    private readonly prismaService: PrismaService,
  ) {
    super();
  }

  @CatchWithSentry('Update - Future Plan error', { rethrowError: true })
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    // Update database with the new subscription details
    const { userSubscription, subscriptionUpgradeInfo, chargebeeSubscription } =
      context;

    const newPriceIds: string[] = this.subscriptionHelper.getNewPriceIds(
      chargebeeSubscription,
    );

    // Using prisma service to avoid importing chargebee service for merge conflict resolution
    const newPrices = await this.prismaService.planSetPrice.findMany({
      where: {
        plan_set_id: userSubscription.studio.plan_set_id,
        price: {
          price_id: { in: newPriceIds },
        },
      },
      include: { price: { include: { chargebee: true } } },
    });

    const newPlanPrice = newPrices.find(
      (planPrice) => !planPrice.price.price_id.includes('Roaming'),
    );

    const newPlan = await this.subscriptionHelper.getSelectedPlan(newPriceIds);
    const allAccessType = this.subscriptionHelper.getAllAccessType(
      newPlan,
      newPriceIds,
    );

    const newPlanItem = subscriptionUpgradeInfo.item;

    // keeping old price_ids for segment analytics
    context.subscriptionUpgradeInfo.price_ids = userSubscription.price_ids;

    const oldSubscriptionItem = userSubscription.subscription_items.find(
      (item) => item.type === PriceType.PLAN,
    );

    const updatedUserSubscription =
      await this.subscriptionRepository.updateByUserId(
        userSubscription.user_id,
        {
          price_ids: newPriceIds,
          item: newPlanItem,
          all_access: allAccessType,
          credit_end_date: userSubscription.credit_end_date,
          next_billing_date: new Date(
            chargebeeSubscription.next_billing_at * 1000,
          ),
          billing_period: chargebeeSubscription.billing_period_unit,
          subscription_items: {
            create: {
              price_id: newPlanPrice.price_id,
              type: PriceType.PLAN,
            },
            update: {
              where: {
                id: oldSubscriptionItem?.id,
              },
              data: { removed_at: new Date() },
            },
          },
        },
      );

    // update credits
    await this.prismaService.user.update({
      where: { id: userSubscription.user_id },
      data: {
        regular_credits: newPlan.total_class,
      },
    });

    context.userSubscription = await this.subscriptionsService.findByUserId(
      updatedUserSubscription.user_id,
    );

    return context;
  }
}

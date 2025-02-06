import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { SubscriptionUpgradeHelpers } from 'src/helpers/subscription/upgrade/subscription-upgrade.helpers';

@Injectable()
export class UpdateDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly subscriptionUpgradeHelpers: SubscriptionUpgradeHelpers,
  ) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    // Update database with the new subscription details
    const { userSubscription, subscriptionUpgradeInfo, chargebeeSubscription } =
      context;

    const newPriceIds: string[] =
      this.subscriptionUpgradeHelpers.getNewPriceIds(chargebeeSubscription);

    const updatedUserSubscription =
      await this.prismaService.subscription.update({
        where: { user_id: userSubscription.user_id },
        data: {
          price_ids: newPriceIds,
          item: subscriptionUpgradeInfo.item,
          all_access: userSubscription.all_access,
        },
      });

    context.userSubscription = await this.subscriptionsService.findByUserId(
      updatedUserSubscription.user_id,
    );

    return context;
  }
}

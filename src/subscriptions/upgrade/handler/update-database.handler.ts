import { Injectable, Inject } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';

@Injectable()
export class UpdateDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly subscriptionHelper: SubscriptionHelper,
  ) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    // Update database with the new subscription details
    const { userSubscription, subscriptionUpgradeInfo, chargebeeSubscription } =
      context;

    const newPriceIds: string[] = this.subscriptionHelper.getNewPriceIds(
      chargebeeSubscription,
    );

    const updatedUserSubscription =
      await this.subscriptionRepository.updateSubscription(
        userSubscription.user_id,
        {
          price_ids: newPriceIds,
          item: subscriptionUpgradeInfo.item,
          all_access: userSubscription.all_access,
        },
      );

    context.userSubscription = await this.subscriptionsService.findByUserId(
      updatedUserSubscription.user_id,
    );

    return context;
  }
}

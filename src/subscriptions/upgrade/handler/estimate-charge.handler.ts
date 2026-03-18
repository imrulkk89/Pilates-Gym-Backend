import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class EstimateChargeHandler extends BaseChainHandler<UpgradeContext> {
  constructor(readonly subscriptionService: SubscriptionsService) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { userSubscription } = context;

    const subscriptionChargebeeId = userSubscription.chargebee_id;
    const showSalesTax = userSubscription.user.country.show_sales_tax;

    await this.subscriptionService.createNextBillingEstimate(
      subscriptionChargebeeId,
      showSalesTax,
      { subscription: userSubscription },
    );

    return context;
  }
}

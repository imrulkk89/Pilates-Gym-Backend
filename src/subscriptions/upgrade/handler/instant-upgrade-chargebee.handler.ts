import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';

@Injectable()
export class InstantUpgradeChargebeeHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    readonly chargebeeService: ChargebeeService,
    readonly subscriptionHelper: SubscriptionHelper,
  ) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo } = context;
    const priceIds = subscriptionUpgradeInfo.price_ids;
    const chargebeeFormattedPriceIds =
      this.subscriptionHelper.toChargebeeFormat(priceIds);

    const {
      subscription: updatedChargebeeSubscription,
      invoice: newChargebeeInvoice,
    } = await this.chargebeeService.updateSubscription(
      subscriptionUpgradeInfo.chargebee_id,
      chargebeeFormattedPriceIds,
      { applyAtTermEnd: false, forceTermReset: true },
    );

    context.chargebeeSubscription = updatedChargebeeSubscription;
    context.chargebeeInvoice = newChargebeeInvoice;
    return context;
  }
}

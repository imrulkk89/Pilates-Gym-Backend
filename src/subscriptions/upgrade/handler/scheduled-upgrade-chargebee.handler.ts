import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';

@Injectable()
export class ScheduledUpgradeChargebeeHandler extends BaseChainHandler<UpgradeContext> {
  constructor(readonly chargebeeService: ChargebeeService) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo } = context;
    const priceIds = subscriptionUpgradeInfo.price_ids;
    const subscriptionPriceIds = priceIds.map((priceId) => ({
      item_price_id: priceId,
    }));

    const { subscription: updatedChargebeeSubscription } =
      await this.chargebeeService.updateSubscription(
        subscriptionUpgradeInfo.chargebee_id,
        subscriptionPriceIds,
        { applyAtTermEnd: true },
      );

    context.chargebeeSubscription = updatedChargebeeSubscription;

    return context;
  }
}

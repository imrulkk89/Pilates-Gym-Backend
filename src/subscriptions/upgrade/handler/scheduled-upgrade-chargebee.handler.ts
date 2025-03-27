import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { ChargebeeSubscriptionPriceId } from 'src/subscriptions/types/subscription';

@Injectable()
export class ScheduledUpgradeChargebeeHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    readonly chargebeeService: ChargebeeService,
    readonly subscriptionHelper: SubscriptionHelper,
  ) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo, userSubscription } = context;
    const priceIds = subscriptionUpgradeInfo.price_ids;
    // const chargebeeFormattedPriceIds = this.formatPriceIds(priceIds);

    const prices = await this.chargebeeService.getPricesFromPlanSet(
      userSubscription.studio.plan_set_id,
      priceIds,
    );

    const chargebeeItems = prices.map((price) =>
      this.chargebeeService.getItemPriceIdFromPlanSet(price),
    );

    const { subscription } = await this.chargebeeService.updateSubscription(
      subscriptionUpgradeInfo.chargebee_id,
      chargebeeItems,
      { applyAtTermEnd: true },
    );

    context.chargebeeSubscription = subscription;

    return context;
  }

  protected formatPriceIds(priceIds: string[]): ChargebeeSubscriptionPriceId[] {
    return this.subscriptionHelper.toChargebeeFormat(priceIds);
  }
}

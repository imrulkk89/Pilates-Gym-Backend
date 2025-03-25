import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { ChargebeeSubscriptionPriceId } from 'src/subscriptions/types/subscription';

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
    const chargebeeFormattedPriceIds = this.formatPriceIds(priceIds);

    const { subscription, invoice } =
      await this.chargebeeService.updateSubscription(
        subscriptionUpgradeInfo.chargebee_id,
        chargebeeFormattedPriceIds,
        { applyAtTermEnd: false, forceTermReset: true },
      );

    context.chargebeeSubscription = subscription;
    context.chargebeeInvoice = invoice;
    return context;
  }

  protected formatPriceIds(priceIds: string[]): ChargebeeSubscriptionPriceId[] {
    return this.subscriptionHelper.toChargebeeFormat(priceIds);
  }
}

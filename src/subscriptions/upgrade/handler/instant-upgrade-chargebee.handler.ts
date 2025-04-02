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
    const { subscriptionUpgradeInfo, userSubscription } = context;
    let priceIds = subscriptionUpgradeInfo.price_ids;
    // const chargebeeFormattedPriceIds = this.formatPriceIds(priceIds);

    const scheduledRemoveRoaming =
      this.subscriptionHelper.checkRoamingRemoveScheduled(
        userSubscription.scheduled_changes,
      );

    if (scheduledRemoveRoaming)
      priceIds = this.subscriptionHelper.removeRoaming(priceIds);

    const prices = await this.chargebeeService.getPricesFromPlanSet(
      userSubscription.studio.plan_set_id,
      priceIds,
    );

    const chargebeeItems = prices.map((price) =>
      this.chargebeeService.getItemPriceIdFromPlanSet(price),
    );

    if (userSubscription.status === 'future') {
      const { subscription } =
        await this.chargebeeService.changeFutureSubscription(
          subscriptionUpgradeInfo.chargebee_id,
          chargebeeItems,
        );
      context.chargebeeSubscription = subscription;
      return context;
    }

    const { subscription, invoice } =
      await this.chargebeeService.updateSubscription(
        subscriptionUpgradeInfo.chargebee_id,
        chargebeeItems,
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

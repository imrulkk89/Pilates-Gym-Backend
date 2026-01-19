import { Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { ChargebeeSubscriptionPriceId } from 'src/subscriptions/types/subscription';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { UpgradeContext } from './context/upgrade-context';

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

    const scheduledRemoveRoaming =
      this.subscriptionHelper.checkRoamingRemoveScheduled(
        userSubscription.scheduled_changes,
      );

    const isNewPlanOffPeak = priceIds.some((priceId) =>
      priceId.includes('Off-Peak'),
    );

    if (scheduledRemoveRoaming || isNewPlanOffPeak)
      priceIds = this.subscriptionHelper.removeRoaming(priceIds);

    const prices = await this.chargebeeService.getPricesFromPlanSet(
      userSubscription.studio.plan_set_id,
      priceIds,
    );

    const chargebeeItems = prices.map((price) =>
      this.chargebeeService.getItemPriceIdFromPlanSet(price),
    );

    const couponIds = subscriptionUpgradeInfo?.coupon ? [subscriptionUpgradeInfo.coupon] : [];

    if (userSubscription.status === 'future') {
      const { subscription } =
        await this.chargebeeService.changeFutureSubscription(
          subscriptionUpgradeInfo.chargebee_id,
          chargebeeItems,
          couponIds,
        );
      context.chargebeeSubscription = subscription;
      return context;
    }

    const { subscription, invoice } =
      await this.chargebeeService.updateSubscription(
        subscriptionUpgradeInfo.chargebee_id,
        chargebeeItems,
        {
          applyAtTermEnd: false,
          forceTermReset: true,
          endTrial: userSubscription.status === SubscriptionStatus.IN_TRIAL,
          couponIds: couponIds
        },
      );

    context.chargebeeSubscription = subscription;
    context.chargebeeInvoice = invoice;
    return context;
  }

  // This function is still used in annual plan handlers. Can remove after editing those handlers
  protected formatPriceIds(priceIds: string[]): ChargebeeSubscriptionPriceId[] {
    let newPriceIds = [...priceIds];

    const hasOffPeak = priceIds.some((priceId) => priceId.includes('OffPeak'));

    // Off peak plans do not support all-access
    if (hasOffPeak) {
      newPriceIds = this.subscriptionHelper.removeRoaming(priceIds);
    }

    return this.subscriptionHelper.toChargebeeFormat(newPriceIds);
  }
}

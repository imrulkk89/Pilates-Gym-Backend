import { Injectable, Inject } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { InvoiceService } from 'src/invoice/invoice.service';

@Injectable()
export class UpdateDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly subscriptionHelper: SubscriptionHelper,
    private readonly invoiceService: InvoiceService,
  ) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    // Update database with the new subscription details
    const {
      userSubscription,
      subscriptionUpgradeInfo,
      chargebeeSubscription,
      chargebeeInvoice,
    } = context;

    const newPriceIds: string[] = this.subscriptionHelper.getNewPriceIds(
      chargebeeSubscription,
    );

    const newPlan = await this.subscriptionHelper.getSelectedPlan(newPriceIds);
    const allAccessType = this.subscriptionHelper.getAllAccessType(
      newPlan,
      newPriceIds,
    );

    const updatedUserSubscription =
      await this.subscriptionRepository.updateSubscription(
        userSubscription.user_id,
        {
          price_ids: newPriceIds,
          item: subscriptionUpgradeInfo.item,
          all_access: allAccessType,
        },
      );

    //Create invoice
    await this.invoiceService.createOrUpdate(chargebeeInvoice);
    for (const transaction of chargebeeInvoice.linked_payments) {
      await this.invoiceService.createOrUpdateTransaction(
        chargebeeInvoice,
        transaction,
      );
    }

    context.userSubscription = await this.subscriptionsService.findByUserId(
      updatedUserSubscription.user_id,
    );

    return context;
  }
}

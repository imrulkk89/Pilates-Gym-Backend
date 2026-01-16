import { Inject, Injectable } from '@nestjs/common';
import { PriceType } from '@prisma/client';
import { Invoice as ChargebeeInvoice } from 'chargebee-typescript/lib/resources/invoice';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { InvoiceService } from 'src/invoice/invoice.service';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class UpdateDatabaseHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly subscriptionHelper: SubscriptionHelper,
    private readonly invoiceService: InvoiceService,
    private readonly prismaService: PrismaService,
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

    // Using prisma service to avoid importing chargebee service for merge conflict resolution
    const newPrices = await this.prismaService.planSetPrice.findMany({
      where: {
        plan_set_id: userSubscription.studio.plan_set_id,
        price: {
          price_id: { in: newPriceIds },
        },
      },
      include: { price: { include: { chargebee: true } } },
    });
    const newPlanPrice = newPrices.find(
      (planPrice) => !planPrice.price.price_id.includes('Roaming'),
    );

    const newPlan = await this.subscriptionHelper.getSelectedPlan(newPriceIds);
    const allAccessType = this.subscriptionHelper.getAllAccessType(
      newPlan,
      newPriceIds,
    );

    const newPlanItem = subscriptionUpgradeInfo.item;

    // keeping old price_ids for segment analytics
    context.subscriptionUpgradeInfo.price_ids = userSubscription.price_ids;

    let updatedUserSubscription: any;

    try {
      updatedUserSubscription =
        await this.subscriptionRepository.updateByUserId(
          userSubscription.user_id,
          {
            price_ids: newPriceIds,
            subscription_items: {
              create: {
                price_id: newPlanPrice.price_id,
                type: PriceType.PLAN,
              },
              update: {
                where: {
                  id: userSubscription.subscription_items.find(
                    (item) => item.type === PriceType.PLAN,
                  )?.id,
                },
                data: { removed_at: new Date() },
              },
            },
            item: newPlanItem,
            all_access: allAccessType,
            status: chargebeeSubscription.status,
            credit_start_date: chargebeeSubscription?.current_term_start
              ? new Date(chargebeeSubscription.current_term_start * 1000)
              : null,
            credit_end_date: userSubscription.credit_end_date,
            start_date: chargebeeSubscription?.current_term_start
              ? new Date(chargebeeSubscription.current_term_start * 1000)
              : null,
            end_date: chargebeeSubscription?.current_term_end
              ? new Date(chargebeeSubscription.current_term_end * 1000)
              : null,
            next_billing_date: new Date(
              chargebeeSubscription.next_billing_at * 1000,
            ),
            billing_period: chargebeeSubscription.billing_period_unit,
            ...(subscriptionUpgradeInfo.coupon !== undefined
              ? { coupon: subscriptionUpgradeInfo.coupon }
              : {}),
          },
        );
    } catch (error) {
      console.log(error);
    }

    const scheduledRemoveRoaming =
      this.subscriptionHelper.checkRoamingRemoveScheduled(
        userSubscription.scheduled_changes,
      );

    if (scheduledRemoveRoaming) {
      await this.prismaService.scheduledSubscriptionChange.delete({
        where: { id: scheduledRemoveRoaming.id },
      });
    }

    // update credits
    await this.prismaService.user.update({
      where: { id: userSubscription.user_id },
      data: {
        regular_credits: userSubscription.user.regular_credits,
        non_expiring_credits: userSubscription.user.non_expiring_credits,
      },
    });

    //Create invoice
    if (chargebeeInvoice) {
      await this.createInvoice(chargebeeInvoice);
    }

    context.userSubscription = await this.subscriptionsService.findByUserId(
      updatedUserSubscription.user_id,
    );

    return context;
  }

  protected async createInvoice(cbInvoice: ChargebeeInvoice): Promise<void> {
    await this.invoiceService.createOrUpdate(cbInvoice);
    for (const transaction of cbInvoice.linked_payments) {
      await this.invoiceService.createOrUpdateTransaction(
        cbInvoice,
        transaction,
      );
    }
  }
}

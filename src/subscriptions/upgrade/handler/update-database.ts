import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { UpgradeContext } from './context/upgrade-context';
import { getNextBillingAmount } from '../../helpers';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';

@Injectable()
export class UpdateDatabase extends BaseChainHandler<UpgradeContext> {
  constructor(private readonly prismaService: PrismaService) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    // Update database with the new subscription details
    const { userSubscription, subscriptionUpgradeInfo, chargebeeSubscription } =
      context;

    const newPriceIds: string[] = this.getNewPriceIds(chargebeeSubscription);

    const updatedUserSubscription =
      await this.prismaService.subscription.update({
        where: { user_id: userSubscription.user_id },
        data: {
          price_ids: newPriceIds,
          item: subscriptionUpgradeInfo.item,
          all_access: userSubscription.all_access,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
          coupon_details: true,
        },
      });

    const subscriptionResponse: SubscriptionResponseDto = {
      ...updatedUserSubscription,
      password: null,
      refresh_token: null,
    };

    const billDetails = getNextBillingAmount(subscriptionResponse);
    context.userSubscription = {
      ...updatedUserSubscription,
      bill_details: billDetails,
    };
    return context;
  }

  protected getNewPriceIds(
    chargebeeSubscription: ChargebeeSubscription,
  ): string[] {
    const newPriceIds: string[] = [];
    const subscriptionItems = chargebeeSubscription.subscription_items;
    subscriptionItems.forEach((element: any) => {
      newPriceIds.push(element.item_price_id);
    });

    return newPriceIds;
  }
}

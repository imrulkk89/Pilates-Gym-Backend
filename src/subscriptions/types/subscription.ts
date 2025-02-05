import { Prisma, Subscription } from '@prisma/client';
import { UpgradeContext } from '../upgrade/handler/context/upgrade-context';
import { BillDetailsDto } from '../dto/response/subscription-response.dto';

export type SubscriptionDetails = Prisma.SubscriptionGetPayload<{
  include: {
    studio: true;
    user: { include: { country: true } };
    chargebee: { include: { item_details: true } };
    coupon_details: true;
    scheduled_changes: {
      include: {
        chargebee_item: true;
        chargebee_price: true;
      };
    };
  };
}>;

export interface SubscriptionUpgradeDetails extends SubscriptionDetails {
  bill_details: BillDetailsDto;
}

export type SubscriptionPriceId = {
  item_price_id: string;
};

export enum UpgradeType {
  INSTANT = 'INSTANT',
  SCHEDULED = 'SCHEDULED',
}

export interface UpgradeActionStrategy {
  upgrade(context: UpgradeContext): Promise<Subscription>;
}

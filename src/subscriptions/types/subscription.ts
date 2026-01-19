import { Prisma } from '@prisma/client';
import { UpgradeContext } from '../upgrade/handler/context/upgrade-context';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';

export type SubscriptionDetails = Prisma.SubscriptionGetPayload<{
  include: {
    studio: true;
    user: { include: { country: { include: { door_access_provider: true } } } };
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

export type ChargebeeSubscriptionPriceId = {
  item_price_id: string;
};

export enum PlanCadenceType {
  MONTHLY = 'MONTHLY',
  ANNUAL = 'ANNUAL',
  ANY = 'ANY',
}

export enum PlanUpdateType {
  INSTANT = 'INSTANT',
  SCHEDULED = 'SCHEDULED',
  FUTURE = 'FUTURE',
}

export interface UpgradeActionStrategy {
  upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto>;
}
export type PlanSetPriceWithPrice = Prisma.PlanSetPriceGetPayload<{
  include: {
    price: true;
  };
}>;

export type PlanSetPriceWithInfo = Prisma.PlanSetPriceGetPayload<{
  include: {
    price: { include: { chargebee: true } };
  };
}>;

export type SubscriptionWithUserStudio = Prisma.SubscriptionGetPayload<{
  include: {
    studio: true;
    user: true;
  };
}>;

export type SubscriptionWithUserStudioPrice = Prisma.SubscriptionGetPayload<{
  include: {
    studio: true;
    user: {
      include: {
        country: { include: { door_access_provider: true } };
        inviter: { select: { invite_flow_type: true } };
      };
    };
    subscription_items: {
      include: { price: { include: { chargebee: true } } };
    };
  };
}>;

export type SubscriptionItemWithPrice = Prisma.SubscriptionItemGetPayload<{
  include: {
    price: { include: { chargebee: true } };
  };
}>;

import { Prisma } from '@prisma/client';

export type SubscriptionDetails = Prisma.SubscriptionGetPayload<{
  include: {
    studio: true;
    user: { include: { country: true } };
    chargebee: { include: { item_details: true } };
    coupon_details: true;
  };
}>;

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

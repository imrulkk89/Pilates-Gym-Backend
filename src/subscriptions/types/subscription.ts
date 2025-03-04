import { Prisma } from '@prisma/client';

export type SubscriptionDetails = Prisma.SubscriptionGetPayload<{
  include: {
    studio: true;
    user: { include: { country: true } };
    chargebee: { include: { item_details: true } };
    coupon_details: true;
  };
}>;

export type SubscriptionWithUserStudio = Prisma.SubscriptionGetPayload<{
  include: {
    studio: true;
    user: true;
  };
}>;

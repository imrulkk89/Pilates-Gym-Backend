import { Prisma } from '@prisma/client';

export type SubscriptionDetails = Prisma.SubscriptionGetPayload<{
  include: {
    studio: true;
    user: { include: { country: true } };
    chargebee: { include: { item_details: true } };
  };
}>;

export type CreditPackDate = {
  credit_start_date: Date;
  credit_end_date: Date;
};

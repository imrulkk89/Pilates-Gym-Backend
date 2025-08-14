import { Prisma } from '@pronto-pilates/pronto-database';

export type UserWithSubscription = Prisma.UserGetPayload<{
  include: {
    subscription: { include: { chargebee: true } };
  };
}>;

export type UserWithCountry = Prisma.UserGetPayload<{
  include: {
    country: true;
  };
}>;

export type UserWithSubscriptionCountry = Prisma.UserGetPayload<{
  include: {
    country: true;
    subscription: { include: { chargebee: true; studio: true } };
  };
}>;

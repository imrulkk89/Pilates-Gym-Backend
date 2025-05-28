import { Prisma } from '@prisma/client';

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

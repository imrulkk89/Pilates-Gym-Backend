import { Prisma } from '@prisma/client';

export type PushToken = {
  [device_id: string]: {
    expo_push_token: string;
    device_native_token: string;
  };
};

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

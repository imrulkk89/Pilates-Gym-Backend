import { ClassInstance, HomeStudio, Prisma } from '@prisma/client';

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

export type UserWithBookingAndClass = {
  first_name: string;
  last_name: string;
  email: string;
  invite_code: string;
  Booking?: {
    class: Pick<ClassInstance, 'id' | 'start_time' | 'end_time' | 'start_date'>;
    studio: Pick<HomeStudio, 'id' | 'name' | 'city' | 'timezone'>;
  }[];
};

export type UserInfoResponsePayload = {
  first_name: string;
  last_name: string;
  email: string;
  invite_code: string;
  class?: Pick<ClassInstance, 'id' | 'start_time' | 'end_time' | 'start_date'>;
  studio?: Pick<HomeStudio, 'id' | 'name' | 'city' | 'timezone'>;
};

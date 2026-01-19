import { ClassInstance, HomeStudio, Prisma } from '@prisma/client';

export type UserWithSubscription = Prisma.UserGetPayload<{
  include: {
    subscription: { include: { chargebee: true } };
    country: { include: { door_access_provider: true } };
  };
}>;

export type UserWithCountry = Prisma.UserGetPayload<{
  include: {
    country: { include: { door_access_provider: true } };
  };
}>;

export type UserWithDoorAccessProvider = Prisma.UserGetPayload<{
  include: {
    country: {
      include: { door_access_provider: true };
    };
  };
}>;

export type UserWithSubscriptionCountry = Prisma.UserGetPayload<{
  include: {
    country: { include: { door_access_provider: true } };
    inviter: { select: { invite_flow_type: true } };
    subscription: { include: { chargebee: true; studio: true } };
  };
}>;

export type UserWithBookingAndClass = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  invite_code: string;
  Booking?: {
    class: Pick<ClassInstance, 'id' | 'start_time' | 'end_time' | 'start_date'>;
    studio: Pick<HomeStudio, 'id' | 'name' | 'city' | 'timezone'> & {
      state: { id: string };
    };
  }[];
  subscription?: {
    studio: Pick<HomeStudio, 'id' | 'name' | 'city' | 'timezone'> & {
      state: { id: string };
    };
  };
  country_id: string;
};

export type UserInfoResponsePayload = {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  invite_code: string;
  class?: Pick<ClassInstance, 'id' | 'start_time' | 'end_time' | 'start_date'>;
  studio?: Pick<HomeStudio, 'id' | 'name' | 'city' | 'timezone'> & {
    state: { id: string };
  };
  country_id: string;
};

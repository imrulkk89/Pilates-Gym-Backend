import { Prisma } from '@prisma/client';

export type StudioWithDetailsAndMemberStats = Prisma.HomeStudioGetPayload<{
  include: {
    country: true;
    state: true;
    booking_settings: true;
    capacity_settings: true;
    plan_set: {
      include: {
        plan_set_prices: {
          include: {
            price: {
              include: { chargebee: true };
            };
          };
        };
      };
    };
  };
}> & {
  peak_plan_members: number;
  off_peak_plan_members: number;
};

export type HomeStudioWithCountry = Prisma.HomeStudioGetPayload<{
  include: {
    country: true;
    state: true;
  };
}>;

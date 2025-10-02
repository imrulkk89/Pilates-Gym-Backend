import { Prisma } from '@prisma/client';

export type StudioWithDetails = Prisma.HomeStudioGetPayload<{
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
}>;
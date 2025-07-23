import { Prisma } from '@pronto-pilates/pronto-database';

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

export type StudioWithPlanSetPrice = Prisma.HomeStudioGetPayload<{
  include: {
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

export type StudioWithPeakOffPeakDetails = StudioWithPlanSetPrice & {
  peak_plan_members: number;
  off_peak_plan_members: number;
};

export type StudioWithRegistrationDetails = StudioWithPeakOffPeakDetails & {
  is_pre_launch: boolean;
  launch_date: Date | null;
  peak_member_limit: number | null;
  off_peak_member_limit: number | null;
  peak_registration_enabled: boolean;
  off_peak_registration_enabled: boolean;
};

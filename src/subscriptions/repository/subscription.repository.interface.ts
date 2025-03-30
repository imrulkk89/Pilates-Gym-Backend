import { Prisma } from '@prisma/client';

export const SUBSCRIPTION_REPOSITORY_INTERFACE = Symbol(
  'SubscriptionRepositoryInterface',
);

export interface SubscriptionRepositoryInterface {
  getSubscriptionByUserId(
    userId: string,
    params?: { include?: Prisma.SubscriptionInclude },
  ): Promise<any>;

  getSubscriptionByChargebeeId(
    chargebeeId: string,
    params?: { include?: Prisma.SubscriptionInclude },
  ): Promise<any>;

  getSubscriptionStatus(userId: string): Promise<string>;

  updateByUserId(
    user_id: string,
    data: any,
    params?: { include?: Prisma.SubscriptionInclude },
  ): Promise<any>;

  calculateCouponEndDate(coupon: string, startDate: Date): Promise<Date | null>;
}

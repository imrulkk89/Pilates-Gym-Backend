import { Prisma } from '@pronto-pilates/pronto-database';
import { SubscriptionItemWithPrice } from '../types/subscription';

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

  getLastPlan(subscriptionId: string): Promise<SubscriptionItemWithPrice>;

  calculateCouponEndDate(coupon: string, startDate: Date): Promise<Date | null>;
}

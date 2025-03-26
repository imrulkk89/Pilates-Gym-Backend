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

  updateSubscription(
    userId: string,
    data: any,
    params?: { include?: any },
  ): Promise<any>;
}

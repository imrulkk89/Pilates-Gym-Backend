import { Prisma } from '@prisma/client';

export const SUBSCRIPTION_REPOSITORY_INTERFACE = Symbol(
  'SubscriptionRespositoryInterface',
);

export interface SubscriptionRespositoryInterface {
  getSubscriptionByUserId(
    userId: string,
    params?: { include?: Prisma.SubscriptionInclude },
  ): Promise<any>;

  getSubscriptionByChargebeeId(
    chargebeeId: string,
    params?: { include?: Prisma.SubscriptionInclude },
  ): Promise<any>;

  getSubscriptionStatus(userId: string): Promise<string>;
}

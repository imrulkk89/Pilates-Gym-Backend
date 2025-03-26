import { Prisma } from '@prisma/client';
import { UpdateSubscriptionDto } from '../dto/update-subscription.dto';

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

  update(
    id: string,
    data: UpdateSubscriptionDto,
    params?: { include?: any },
  ): Promise<any>;

  updateSubscriptionByUserId(
    userId: string,
    data: any,
    params?: { include?: any },
  ): Promise<any>;
}

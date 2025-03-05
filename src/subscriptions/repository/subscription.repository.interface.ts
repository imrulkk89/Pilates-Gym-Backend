import { UpdateSubscriptionDto } from '../dto/update-subscription.dto';

export const SUBSCRIPTION_REPOSITORY_INTERFACE = Symbol(
  'SubscriptionRepositoryInterface',
);

export interface SubscriptionRepositoryInterface {
  getSubscriptionByUserId(
    userId: string,
    params?: { include?: any },
  ): Promise<any>;

  getSubscriptionByChargebeeId(
    chargebeeId: string,
    params?: { include?: any },
  ): Promise<any>;

  getSubscriptionStatus(userId: string): Promise<string>;

  update(
    id: string,
    data: UpdateSubscriptionDto,
    params?: { include?: any },
  ): Promise<any>;
  
  updateSubscription(
    userId: string,
    data: any,
    params?: { include?: any },
  ): Promise<any>;
}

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

  updateSubscription(
    userId: string,
    data: any,
    params?: { include?: any },
  ): Promise<any>;

  getMemberKisiId(userId: string): Promise<number>;
}

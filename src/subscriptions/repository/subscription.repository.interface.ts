export const SUBSCRIPTION_REPOSITORY_INTERFACE = Symbol(
  'SubscriptionRespositoryInterface',
);

export interface SubscriptionRespositoryInterface {
  getSubscriptionByUserId(
    userId: string,
    params?: { include?: any },
  ): Promise<any>;

  getSubscriptionByChargebeeId(
    chargebeeId: string,
    params?: { include?: any },
  ): Promise<any>;

  getSubscriptionStatus(userId: string): Promise<string>;
}

export const SubscriptionInterfaceToken = Symbol('SubscriptionInterface');

export interface SubscriptionInterface {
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

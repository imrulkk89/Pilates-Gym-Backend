import { Subscription } from '@prisma/client';

export interface BookingRepository {
  getSubscription(userId: string): Promise<Subscription>;
  getSubscriptionStatus(userId: string): Promise<string>;
}

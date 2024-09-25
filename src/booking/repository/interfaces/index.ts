export interface BookingRepository {
  getSubscriptionStatus(userId: string): Promise<string>;
}

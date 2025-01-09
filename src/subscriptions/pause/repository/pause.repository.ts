import { Injectable } from '@nestjs/common';
import { User, PauseType, Coupon } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';

@Injectable()
export class PauseRepository {
  constructor(private readonly prismaService: PrismaService) {}

  async getSubscription(userId: string): Promise<SubscriptionDetails> {
    return await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: { include: { item_details: true } },
        coupon_details: true,
      },
    });
  }

  async getSubscriptionByChargebeeId(
    subscriptionChargebeeId: string,
  ): Promise<SubscriptionDetails> {
    return await this.prismaService.subscription.findUnique({
      where: {
        chargebee_id: subscriptionChargebeeId,
      },
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: { include: { item_details: true } },
        coupon_details: true,
      },
    });
  }

  async updateSubscription(
    chargebeeSubscription: Partial<ChargebeeSubscription>,
    pauseType?: PauseType,
    creditEndDate?: Date,
    couponEndDate?: Date,
  ): Promise<SubscriptionDetails> {
    return await this.prismaService.subscription.update({
      where: { chargebee_id: chargebeeSubscription.id },
      data: {
        pause_date: chargebeeSubscription?.pause_date
          ? new Date(chargebeeSubscription.pause_date * 1000)
          : null,
        resume_date: chargebeeSubscription?.resume_date
          ? new Date(chargebeeSubscription.resume_date * 1000)
          : null,
        end_date: chargebeeSubscription?.current_term_end
          ? new Date(chargebeeSubscription.current_term_end * 1000)
          : undefined,
        next_billing_date: chargebeeSubscription?.next_billing_at
          ? new Date(chargebeeSubscription.next_billing_at * 1000)
          : undefined,
        credit_end_date: creditEndDate ?? undefined, // This will skip updating if undefined
        pause_type: pauseType ?? null,
        status: chargebeeSubscription?.status ?? undefined,
        coupon_expire_at: couponEndDate ?? undefined, // This will skip updating if undefined
      },
      include: {
        studio: true,
        user: { include: { country: true } },
        chargebee: { include: { item_details: true } },
        coupon_details: true,
      },
    });
  }

  async getUserDetails(userId: string): Promise<User> {
    return await this.prismaService.user.findUnique({ where: { id: userId } });
  }

  async getMemberKisiId(userId: string): Promise<number> {
    const user: User = await this.getUserDetails(userId);
    return user.kisi_id;
  }

  async getSubscriptionStatus(userId: string): Promise<string> {
    const subscription: SubscriptionDetails =
      await this.getSubscription(userId);
    return subscription.status;
  }

  async getCouponInfo(coupon: string): Promise<Coupon> {
    return await this.prismaService.coupon.findUnique({
      where: { chargebee_id: coupon },
    });
  }
}

import { Injectable } from '@nestjs/common';
import { Prisma, Subscription } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionRepositoryInterface } from './subscription.repository.interface';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';
import { getCouponEndDate } from '../helpers';

@Injectable()
export class SubscriptionRepository implements SubscriptionRepositoryInterface {
  constructor(private readonly prismaService: PrismaService) {}

  async getSubscriptionByUserId(
    userId: string,
    params: { include?: any } = {},
  ): Promise<any> {
    return await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
      ...params,
    });
  }

  async getSubscriptionByChargebeeId(
    chargebeeId: string,
    params: { include?: any } = {},
  ): Promise<any> {
    return await this.prismaService.subscription.findUnique({
      where: { chargebee_id: chargebeeId },
      ...params,
    });
  }

  async getSubscriptionStatus(userId: string): Promise<string> {
    const subscription: Subscription =
      await this.getSubscriptionByUserId(userId);
    return subscription.status;
  }

  async updateByUserId(
    user_id: string,
    data: any,
    params?: { include?: Prisma.SubscriptionInclude },
  ): Promise<any> {
    return await this.prismaService.subscription.update({
      where: { user_id },
      data,
      ...params,
    });
  }

  async calculateCouponEndDate(
    coupon: string,
    startDate: Date,
  ): Promise<Date | null> {
    if (!coupon) return null;
    const couponInfo = await this.prismaService.coupon.findUnique({
      where: { chargebee_id: coupon },
    });

    const subscriptionInfo: Partial<SubscriptionResponseDto> = {
      coupon_applied_at: startDate,
    };

    return getCouponEndDate(couponInfo, subscriptionInfo);
  }
}

import { Injectable } from '@nestjs/common';
import { Prisma, Subscription } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionRepositoryInterface } from './subscription.repository.interface';
import { SubscriptionItemWithPrice } from '../types/subscription';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';
import { getCouponEndDate } from '../helpers';
import { addHours } from 'date-fns';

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

  async getLastPlan(
    subscriptionId: string,
  ): Promise<SubscriptionItemWithPrice> {
    return await this.prismaService.subscriptionItem.findFirst({
      where: { subscription_id: subscriptionId, removed_at: { not: null } },
      include: {
        price: { include: { chargebee: true } },
      },
      take: 1,
      orderBy: { removed_at: 'desc' },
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

    const couponEndDate = getCouponEndDate(couponInfo, subscriptionInfo);

    return couponEndDate ? addHours(couponEndDate, 1) : null;
  }
}

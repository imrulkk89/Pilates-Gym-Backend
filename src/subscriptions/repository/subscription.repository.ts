import { Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionRepositoryInterface } from './subscription.repository.interface';
import { UpdateSubscriptionDto } from '../dto/update-subscription.dto';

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

  async update(
    id: string,
    data: UpdateSubscriptionDto,
    params?: { include?: any },
  ): Promise<any> {
    return await this.prismaService.subscription.update({
      where: { id },
      data,
      ...params,
    });
  }

  updateSubscriptionByUserId(
    userId: string,
    data: any,
    params?: { include?: any },
  ): Promise<any> {
    return this.prismaService.subscription.update({
      where: { user_id: userId },
      data,
      ...params,
    });
  }
}

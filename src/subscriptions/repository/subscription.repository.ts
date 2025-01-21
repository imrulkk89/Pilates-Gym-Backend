import { Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class SubscriptionRepository {
  constructor(private readonly prismaService: PrismaService) {}

  async getSubscriptionByUserId(userId: string): Promise<Subscription> {
    return await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
    });
  }

  async getSubscriptionStatus(userId: string): Promise<string> {
    const subscription: Subscription =
      await this.getSubscriptionByUserId(userId);
    return subscription.status;
  }
}

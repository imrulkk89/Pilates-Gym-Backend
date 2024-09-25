import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Subscription } from '@prisma/client';
import { BookingRepository } from './interfaces';

@Injectable()
export class PrismaBookingRepository implements BookingRepository {
  constructor(private readonly prismaService: PrismaService) {}

  async getSubscription(userId: string): Promise<Subscription> {
    return await this.prismaService.subscription.findUnique({
      where: { user_id: userId },
    });
  }

  async getSubscriptionStatus(userId: string): Promise<string> {
    const subscription: Subscription = await this.getSubscription(userId);
    return subscription.status;
  }
}

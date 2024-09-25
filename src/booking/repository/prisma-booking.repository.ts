import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Subscription } from '@prisma/client';
import { BookingRepository } from './interfaces';

@Injectable()
export class PrismaBookingRepository implements BookingRepository {
  constructor(private readonly prismaService: PrismaService) {}

  async getSubscriptionStatus(userId: string): Promise<string> {
    const subscription: Subscription =
      await this.prismaService.subscription.findFirst({
        where: { user_id: userId },
      });
    return subscription.status;
  }
}

import { Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import { exclude } from 'src/helpers/sanitize';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';

enum SubscriptionStatus {
  ACTIVE = 'active',
  CANCELED = 'canceled',
}

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
  ) {}

  async create(
    chargebeeId: string,
    monthlyBill: number,
    startDate: Date,
    endDate: Date,
    userData: CreateUserDto,
  ): Promise<Subscription> {
    return await this.prismaService.subscription.create({
      data: {
        chargebee_id: chargebeeId,
        survey_id: userData.survey_id,
        studio_id: userData.studio_id,
        user_email: userData.email,
        item: userData.item,
        price_ids: userData.price_ids,
        monthly_bill: monthlyBill,
        start_date: startDate,
        end_date: endDate,
      },
    });
  }

  async findByUserEmail(email: string): Promise<Subscription> {
    const result = await this.prismaService.subscription.findUnique({
      where: { user_email: email },
      include: {
        studio: true,
        user: true,
        chargebee: true,
      },
    });
    const sanitizeUser = exclude(result.user, 'password', 'refresh_token');
    result.user = sanitizeUser;
    return result;
  }

  async findAll(): Promise<Subscription[]> {
    return await this.prismaService.subscription.findMany({
      include: {
        studio: true,
        user: true,
        chargebee: true,
      },
    });
  }

  async cancelSubscription(email: string): Promise<Subscription> {
    let updatedSubscription = await this.prismaService.subscription.update({
      where: { user_email: email },
      data: { status: SubscriptionStatus.CANCELED },
    });

    const chargebeeResult = await this.chargebeeService.cancelSubscription(
      updatedSubscription.chargebee_id,
    );

    if (!chargebeeResult || chargebeeResult?.status !== 'non_renewing') {
      updatedSubscription = await this.prismaService.subscription.update({
        where: { user_email: email },
        data: { status: SubscriptionStatus.ACTIVE },
      });
    }

    return updatedSubscription;
  }
}

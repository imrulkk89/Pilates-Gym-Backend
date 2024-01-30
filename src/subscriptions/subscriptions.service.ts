import { Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
  ) {}

  async create(
    chargebeeId: string,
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
      },
    });
  }

  async findByUserEmail(email: string): Promise<Subscription> {
    return await this.prismaService.subscription.findUnique({
      where: { user_email: email },
    });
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
}

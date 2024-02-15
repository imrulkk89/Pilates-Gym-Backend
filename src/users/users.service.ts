import {
  Injectable,
  BadGatewayException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDTO } from './dto/update-user.dto';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';

@Injectable()
export class UsersService {
  constructor(
    private prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly subscriptionService: SubscriptionsService,
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    const chargebeeCustomer =
      await this.chargebeeService.createCustomer(createUserDto);
    if (!chargebeeCustomer)
      throw new BadGatewayException(
        'Can not create Customer in ChargeBee Account',
      );

    const customerId = chargebeeCustomer.id;

    const user = await this.prismaService.user.create({
      data: {
        first_name: createUserDto.first_name,
        last_name: createUserDto.last_name,
        email: createUserDto.email,
        chargebee_id: customerId,
        phone: createUserDto.phone,
        password: createUserDto.password,
        status: createUserDto.status,
        birth_date: new Date(createUserDto.birth_date),
        marketing_email: createUserDto.marketing_email,
        marketing_sms: createUserDto.marketing_sms,
      },
    });

    const subscriptionItems = [];
    const priceIds = createUserDto.price_ids;

    const chargebeeInfo = await this.chargebeeService.findAll();

    priceIds.forEach((item) => {
      chargebeeInfo.forEach((element) => {
        if (item === element.price_id) {
          subscriptionItems.push({
            item_price_id: element.price_id,
            unit_price: element.price,
          });
        }
      });
    });

    const chargebeeSubscription =
      await this.chargebeeService.createSubscription(
        customerId,
        subscriptionItems,
      );

    const subscriptionId = chargebeeSubscription.id;
    const monthlyBill = chargebeeSubscription.mrr;
    const startDate = new Date(chargebeeSubscription.current_term_start * 1000);
    const endDate = new Date(chargebeeSubscription.current_term_end * 1000);

    await this.subscriptionService.create(
      subscriptionId,
      monthlyBill,
      startDate,
      endDate,
      createUserDto,
    );

    return user;
  }

  async findUserById(id: number): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: { id },
    });
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: { email },
    });
  }

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.findUserByEmail(email);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (isPasswordValid) {
      return user;
    }

    return null;
  }

  async update(email: string, updateUserDto: UpdateUserDTO): Promise<User> {
    return this.prismaService.user.update({
      where: { email },
      data: { ...updateUserDto },
    });
  }
}

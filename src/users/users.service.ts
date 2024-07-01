import {
  Injectable,
  BadGatewayException,
  NotFoundException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { Subscription, User, ScheduledJobType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDTO } from './dto/update-user.dto';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import { KisiService } from 'src/kisi/kisi.service';
import { addMinutes, addMonths } from 'date-fns';
import { SchedulerService } from 'src/scheduler/scheduler.service';

@Injectable()
export class UsersService {
  constructor(
    private prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly subscriptionService: SubscriptionsService,
    private readonly kisiService: KisiService,
    private readonly schedulerService: SchedulerService
  ) {}

  async create(createUserDto: CreateUserDto): Promise<User> {
    try {
      const { customer, card: customerCard } =
        await this.chargebeeService.createCustomer(createUserDto);
      if (!customer)
        throw new BadGatewayException(
          'Can not create Customer in ChargeBee Account',
        );

      const customerId = customer.id;
      const chargebeeInfo = await this.chargebeeService.findAll();

      const selectedPlan = chargebeeInfo.find(
        (item) => item.item_id === createUserDto.item,
      );

      const isRoaming =
        createUserDto?.price_ids.includes('Roaming-AUD-Monthly') ||
        createUserDto?.price_ids.includes('Roaming-AUD-Yearly');

      const user = await this.prismaService.user.create({
        data: {
          first_name: createUserDto.first_name,
          last_name: createUserDto.last_name,
          email: createUserDto.email.toLowerCase(),
          chargebee_id: customerId,
          phone: createUserDto.phone,
          password: createUserDto.password,
          status: createUserDto.status,
          birth_date: new Date(createUserDto.birth_date),
          marketing_email: createUserDto.marketing_email,
          marketing_sms: createUserDto.marketing_sms,
          card_type: customerCard.card_type,
          masked_card_number: customerCard.masked_number,
          card_exp_month: customerCard.expiry_month,
          card_exp_year: customerCard.expiry_year,
          regular_credits: selectedPlan.total_class,
          country_id: createUserDto.country_id,
          billing_address: createUserDto.billing_address,
        },
      });

      const priceIds = createUserDto.price_ids;
      const subscriptionItems = priceIds.map((priceId) => ({
        item_price_id: priceId,
      }));
      const couponIds =
        createUserDto.coupon.length > 0 ? [createUserDto.coupon] : [];

      const { subscription, invoice, card } =
        await this.chargebeeService.createSubscription(
          customerId,
          subscriptionItems,
          couponIds,
        );

      const subscriptionId = subscription.id;
      const billingPeriod = createUserDto.billing_period;
      const startDate = new Date(subscription.current_term_start * 1000);
      const endDate = addMonths(startDate, 1);
      const nextBillingDate = new Date(subscription.next_billing_at * 1000);

      const newSubscription: Subscription =
        await this.subscriptionService.create(
          subscriptionId,
          billingPeriod,
          startDate,
          endDate,
          nextBillingDate,
          { ...createUserDto, id: user.id },
        );

      if(newSubscription.billing_period === 'year'){
        let executeAt: Date = newSubscription.end_date;

        /* Chargebee hook will renew the subscription
        so we need to set scheduler after a month of subscription renewal date */
        if(executeAt == newSubscription.next_billing_date){
          executeAt = addMonths(executeAt, 1);
        }
        
        if(user.email.includes('prontotest.com')){
           executeAt = addMinutes( new Date(), 10);          
        }

        this.schedulerService.createOrUpdateSchedule(
          executeAt,
          ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
          {
            subscription_id: newSubscription.id
          },
          true
        );
      }

      //create invoice
      await this.prismaService.invoice.create({
        data: {
          chargebee_id: invoice.id,
          user_id: user.id,
          subscription_id: newSubscription.chargebee_id,
          price_ids: priceIds,
          sub_total: invoice.sub_total,
          masked_card_number: card.masked_number,
          currency_code: invoice.currency_code,
          date_from: new Date(invoice.line_items[0].date_from * 1000),
          date_to: new Date(invoice.line_items[0].date_to * 1000),
          paid_date: new Date(invoice.paid_at * 1000),
          status: invoice.status,
          description: selectedPlan.name,
          tax: invoice.tax,
        },
      });

      // Create Kisi Member account after user + subscription are created
      const kisiMember = await this.kisiService.createMember(
        createUserDto.email.toLowerCase(),
        `${createUserDto.first_name} ${createUserDto.last_name}`,
      );

      await this.prismaService.user.update({
        where: { id: user.id },
        data: {
          kisi_id: kisiMember.id,
        },
      });

      // Assign Kisi Roles after user + subscription are created
      if (isRoaming || selectedPlan.item_id === 'Enthusiast-Plan') {
        await this.kisiService.assignRoles(kisiMember.id, {
          allAccess: true,
        });
      } else {
        const studio = await this.prismaService.homeStudio.findUnique({
          where: { id: createUserDto.studio_id },
        });

        await this.kisiService.assignRoles(kisiMember.id, {
          allAccess: false,
          group_id: parseInt(studio.kisi_group_id),
        });
      }

      return user;
    } catch (error) {
      console.log(error);
    }
  }

  async findUserById(id: string): Promise<any> {
    return this.prismaService.user.findUnique({
      where: {
        id: id,
        deleted_at: null,
      },
      include: { subscription: true },
    });
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.prismaService.user.findUnique({
      where: {
        email: email.toLowerCase(),
        deleted_at: null,
      },
      include: { subscription: true },
    });
  }

  async findUserByResetToken(token: string): Promise<User | null> {
    return this.prismaService.user.findFirst({
      where: {
        reset_token: token,
        deleted_at: null,
      },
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

  async update(userId: string, updateUserDto: UpdateUserDTO): Promise<User> {
    const originalUser = await this.findUserById(userId);

    let kisi_id = originalUser.kisi_id;

    // If email has changed, create new Kisi account
    if (updateUserDto.email && originalUser.email !== updateUserDto.email) {
      const kisiMember = await this.kisiService.createMember(
        updateUserDto.email,
        `${updateUserDto.first_name} ${updateUserDto.last_name}`,
      );

      kisi_id = kisiMember.id;
    }

    const updatedUser = await this.prismaService.user.update({
      where: { id: userId },
      data: { ...updateUserDto, kisi_id },
    });

    return updatedUser;
  }

  async updateUserCard(userId: string, newCard: UpdateUserDTO): Promise<User> {
    try {
      const chargebeeCustomerId = newCard.chargebee_id;

      const { customer, payment_source } =
        await this.chargebeeService.updateUserCard(
          chargebeeCustomerId,
          newCard,
        );

      const updatedCard = payment_source.card;

      if (customer && updatedCard) {
        return await this.prismaService.user.update({
          where: { id: userId },
          data: {
            card_type: updatedCard.brand,
            masked_card_number: updatedCard.masked_number,
            card_exp_month: updatedCard.expiry_month,
            card_exp_year: updatedCard.expiry_year,
          },
        });
      } else {
        return await this.prismaService.user.findUnique({
          where: { id: userId },
        });
      }
    } catch (error) {
      throw new HttpException(error, HttpStatus.NOT_ACCEPTABLE);
    }
  }

  async removeUser(userId: string): Promise<User> {
    return this.prismaService.user.update({
      where: { id: userId },
      data: {
        deleted_at: new Date(),
      },
    });
  }
}

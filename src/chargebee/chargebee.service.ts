import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateChargebeeInfoDto } from './dto/create-chargebee-info.dto';
import { ChargeBee } from 'chargebee-typescript';
import { ConfigService } from '@nestjs/config';
import { BillingAddressDto, CreateUserDto } from 'src/users/dto/create-user.dto';
import { ChargebeeInfo } from '@prisma/client';
import { UpdateUserDTO } from 'src/users/dto/update-user.dto';

@Injectable()
export class ChargebeeService {
  private chargebee: ChargeBee;
  constructor(
    private readonly prismaService: PrismaService,
    configService: ConfigService,
  ) {
    this.chargebee = new ChargeBee();
    this.chargebee.configure({
      site: configService.get('CHARGEBEE_SITE'),
      api_key: configService.get('CHARGEBEE_API_KEY'),
    });
  }

  async sync(): Promise<void> {
    try {
      const itemResult = await this.chargebee.item.list({}).request();
      const items = itemResult.list.map((element: any) => element.item);

      const priceResult = await this.chargebee.item_price.list({}).request();
      const prices = priceResult.list.map((element: any) => element.item_price);

      const chargebeeItems = [];

      items.forEach((item: any) => {
        chargebeeItems.push({
          item_id: item.id,
          name: item.name,
          description: item?.description || null,
          family_id: item.item_family_id,
          type: item.type,
          status: item.status,
        });
      });

      const result = [];

      chargebeeItems.forEach((item: any) => {
        prices.forEach((price: any) => {
          if (item.item_id === price.item_id) {
            result.push({
              ...item,
              price_id: price.id,
              price: price.price,
              pricing_model: price.pricing_model,
              currency: price.currency_code,
              period: price?.period || null,
              period_unit: price?.period_unit || null,
            });
          }
        });
      });

      return await this.updateOrCreateMany(result);
    } catch (error) {
      console.log(error);
    }
  }

  async createCustomer(createCustomerDto: CreateUserDto): Promise<any> {

    const billingAddress = createCustomerDto.billing_address as BillingAddressDto;
    
    const result = await this.chargebee.customer
      .create({
        first_name: createCustomerDto.first_name,
        last_name: createCustomerDto.last_name,
        email: createCustomerDto.email,
        card: {
          number: createCustomerDto.card_no,
          expiry_month: createCustomerDto.card_exp_month,
          expiry_year: createCustomerDto.card_exp_year,
          cvv: createCustomerDto.card_cvv,
        },
        billing_address: billingAddress
      })
      .request();

    return result;
  }

  async createSubscription(
    chargebee_customer_id: string,
    subscriptionItems: any,
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .create_with_items(chargebee_customer_id, {
        subscription_items: subscriptionItems,
      })
      .request();

    return result;
  }

  async findAll(): Promise<ChargebeeInfo[]> {
    return await this.prismaService.chargebeeInfo.findMany();
  }

  async findAllPlans(): Promise<ChargebeeInfo[]> {
    return await this.prismaService.chargebeeInfo.findMany({
      where: { type: 'plan' },
    });
  }

  private async updateOrCreateMany(
    chargebeeInfos: CreateChargebeeInfoDto[],
  ): Promise<void> {
    for (const chargebeeInfo of chargebeeInfos) {
      await this.prismaService.chargebeeInfo.upsert({
        where: { item_id: chargebeeInfo.item_id },
        update: chargebeeInfo,
        create: chargebeeInfo,
      });
    }
  }

  async cancelSubscription(chargebee_subscription_id: string): Promise<any> {
    const result = await this.chargebee.subscription
      .cancel_for_items(chargebee_subscription_id, {
        end_of_term: true,
      })
      .request();

    return result.subscription;
  }

  async pauseSubscription(
    chargebee_subscription_id: string,
    resumeDate: number,
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .pause(chargebee_subscription_id, {
        pause_option: 'immediately',
        resume_date: resumeDate,
      })
      .request();

    return result.subscription;
  }

  async reactivateCanceledSubs(
    chargebee_subscription_id: string,
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .remove_scheduled_cancellation(chargebee_subscription_id, {})
      .request();

    return result.subscription;
  }

  async reactivatePausedSubs(chargebee_subscription_id: string): Promise<any> {
    const result = await this.chargebee.subscription
      .resume(chargebee_subscription_id, {
        resume_option: 'immediately',
      })
      .request();

    return result.subscription;
  }

  async updateSubscription(
    chargebee_subscription_id: string,
    subscriptionItems: any,
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .update_for_items(chargebee_subscription_id, {
        invoice_immediately: true,
        replace_items_list: true,
        subscription_items: subscriptionItems,
      })
      .request();

    return result;
  }

  async upgradeSubscription(
    subscriptionId: string,
    subscriptionItems: any,
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .update_for_items(subscriptionId, {
        invoice_immediately: true,
        replace_items_list: true,
        subscription_items: subscriptionItems,
      })
      .request();

    return result;
  }

  async downgradeSubscription(
    subscriptionId: string,
    subscriptionItems: any,
  ): Promise<any> {
    const { subscription } = await this.chargebee.subscription
      .update_for_items(subscriptionId, {
        replace_items_list: true,
        end_of_term: true,
        subscription_items: subscriptionItems,
      })
      .request();

    return subscription;
  }

  async getInvoicePdf(invoice_id: string) {
    return await this.chargebee.invoice.pdf(invoice_id).request();
  }

  async updateUserCard(customerId: string, cardInfo: UpdateUserDTO) {
    const result = await this.chargebee.payment_source
      .create_card({
        replace_primary_payment_source: true,
        customer_id: customerId,
        card: {
          number: cardInfo.card_no,
          cvv: cardInfo.card_cvv,
          expiry_month: cardInfo.card_exp_month,
          expiry_year: cardInfo.card_exp_year,
        },
      })
      .request();

    return result;
  }

  async findByItemId(itemId: string){
    return this.prismaService.chargebeeInfo.findUnique({
      where: { item_id: itemId }
    });
  }
}

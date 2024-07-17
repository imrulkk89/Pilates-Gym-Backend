import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateChargebeeInfoDto } from './dto/create-chargebee-info.dto';
import { ChargeBee } from 'chargebee-typescript';
import { ConfigService } from '@nestjs/config';
import {
  BillingAddressDto,
  CreateUserDto,
} from 'src/users/dto/create-user.dto';
import { UpdateUserDTO } from 'src/users/dto/update-user.dto';
import { Result as ChargebeeResult } from 'chargebee-typescript/lib/result';
import { RefundReasonCode } from './types/index';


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

  async sync(): Promise<any> {
    try {
      const itemResult = await this.chargebee.item.list({}).request();
      const items = itemResult.list.map((element: any) => element.item);

      // Default limit is 10 - increased to 20 to capture all chargebee products
      const priceResult = await this.chargebee.item_price
        .list({ limit: 20 })
        .request();
      const prices = priceResult.list.map((element: any) => element.item_price);

      const couponResult = await this.chargebee.coupon.list({}).request();
      const couponList = couponResult.list.map(
        (element: any) => element.coupon,
      );

      const country = await this.prismaService.country.findUnique({
        where: { name: 'Australia' },
      });

      const chargebeeInfos = [];
      items.forEach((item: any) => {
        const data: any = {
          item_id: item.id,
          name: item.name,
          description: item?.description || null,
          family_id: item.item_family_id,
          type: item.type,
          status: item.status,
          meta_data: item?.metadata || null,
        };

        if (item?.metadata?.total_class)
          data.total_class = item.metadata.total_class;

        if (item?.metadata?.class_price)
          data.class_price = item.metadata.class_price;

        chargebeeInfos.push(data);
      });

      chargebeeInfos.sort((a, b) => a.meta_data?.order - b.meta_data?.order);

      await Promise.all(
        chargebeeInfos.map(async (chargebeeInfo, index) => {
          const data = {
            ...chargebeeInfo,
            order: index + 1,
          };

          return await this.prismaService.chargebeeInfo.upsert({
            where: { item_id: chargebeeInfo.item_id },
            update: data,
            create: data,
          });
        }),
      );

      const chargebeeItems = [];
      prices.forEach((element: any) => {
        chargebeeItems.push({
          item: element.item_id,
          price_id: element.id,
          price: element.price,
          pricing_model: element.pricing_model,
          country_id: country.id,
          currency: element.currency_code,
          period: element?.period || null,
          period_unit: element?.period_unit || null,
        });
      });

      for (const chargebeeItem of chargebeeItems) {
        await this.prismaService.chargebeeItem.upsert({
          where: { price_id: chargebeeItem.price_id },
          update: chargebeeItem,
          create: chargebeeItem,
        });
      }

      const coupons = [];
      couponList.forEach((coupon: any) => {
        const applicableItems = [];

        if (coupon.apply_on === 'each_specified_item') {
          coupon.item_constraints.forEach((element: any) => {
            element.item_price_ids &&
              element.item_price_ids.forEach((item: any) => {
                applicableItems.push(item);
              });
          });
        }

        coupons.push({
          chargebee_id: coupon.id,
          invoice_name: coupon?.invoice_name || null,
          discount_type: coupon.discount_type,
          discount_value: coupon.discount_percentage,
          duration_type: coupon.duration_type,
          valid_till: coupon.valid_till
            ? new Date(coupon.valid_till * 1000)
            : null,
          redemptions: coupon.redemptions,
          apply_on: coupon.apply_on,
          applicable_items: applicableItems,
          status: coupon.status,
        });
      });

      for (const coupon of coupons) {
        await this.prismaService.coupon.upsert({
          where: { chargebee_id: coupon.chargebee_id },
          update: coupon,
          create: coupon,
        });
      }

      return { message: 'succesfully sync with chargebee.' };
    } catch (error) {
      console.log(error);
    }
  }

  async createCustomer(createCustomerDto: CreateUserDto): Promise<any> {
    const billingAddress =
      createCustomerDto.billing_address as BillingAddressDto;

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
        billing_address: billingAddress,
      })
      .request();

    return result;
  }

  async createSubscription(
    chargebee_customer_id: string,
    subscriptionItems: any,
    couponIds: string[],
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .create_with_items(chargebee_customer_id, {
        subscription_items: subscriptionItems,
        coupon_ids: couponIds,
      })
      .request();

    return result;
  }

  async findAll(): Promise<any[]> {
    return await this.prismaService.$queryRaw`
    SELECT 
      CI.name, 
      CI.description, 
      CI.family_id, 
      CI.type, 
      CI.total_class, 
      CI.class_price, 
      CI.item_id, 
      CT.price_id, 
      CT.price,
      CT.pricing_model,
      CT.country_id,
      CO.name AS country_name,
      CT.tax,
      CT.currency,
      CT.period,
      CT.period_unit,
      CI.status
    FROM public."ChargebeeInfo" AS CI
    LEFT JOIN public."ChargebeeItem" AS CT ON CI.item_id = CT.item
    LEFT JOIN public."Country" AS CO ON CT.country_id = CO.id;
    `;
  }

  async findAllPlans(): Promise<any[]> {
    return await this.prismaService.$queryRaw`
    SELECT
      CI.order,
      CT.id,
      CI.name, 
      CI.item_id, 
      CT.price_id,       
      CI.total_class, 
      CI.class_price,
	    CT.price,
	    CT.tax,
      CT.period_unit,
      CI.meta_data
    FROM public."ChargebeeInfo" AS CI
    INNER JOIN public."ChargebeeItem" AS CT 
    ON CI.item_id = CT.item AND CI.status = 'active' AND (CI.type = 'plan' OR CI.type = 'addon')
    ORDER BY CI.order ASC;
  `;
  }

  async findAllShopItems(): Promise<any[]> {
    return await this.prismaService.$queryRaw`
    SELECT
      CI.order,
      CT.id,
      CI.name, 
      CI.item_id, 
      CT.price_id,       
      CI.total_class, 
      CI.class_price,
	    CT.price,
	    CT.tax,
      CT.period_unit,
      CI.meta_data
    FROM public."ChargebeeInfo" AS CI
    INNER JOIN public."ChargebeeItem" AS CT 
    ON CI.item_id = CT.item AND CI.status = 'active' AND (CI.item_id = 'Pronto-Grip-Socks')
    ORDER BY CI.order ASC;
  `;
  }

  async getTransaction(transactionId: string): Promise<any> {
    const result = await this.chargebee.transaction
      .retrieve(transactionId)
      .request();

    return result.transaction;
  }

  async getInvoice(invoiceId: string): Promise<any> {
    const result = await this.chargebee.invoice.retrieve(invoiceId).request();

    return result.invoice;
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
    { applyAtTermEnd = false }: { applyAtTermEnd?: boolean } = {},
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .update_for_items(chargebee_subscription_id, {
        invoice_immediately: true,
        replace_items_list: true,
        end_of_term: applyAtTermEnd,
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

  async findByItemId(itemId: string) {
    return this.prismaService.chargebeeInfo.findUnique({
      where: { item_id: itemId },
      include: {
        item_details: true,
      },
    });
  }

  async findByPriceId(priceId: string) {
    return this.prismaService.chargebeeItem.findUnique({
      where: { price_id: priceId },
      include: {
        chargebee: true,
      },
    });
  }

  async retryPayment(invoiceId: string) {
    const result = await this.chargebee.invoice
      .collect_payment(invoiceId)
      .request();

    return result;
  }

  async createLateFeeCharge(customerId: string) {
    const result = await this.chargebee.invoice
      .create_for_charge_items_and_charges({
        customer_id: customerId,
        item_prices: [
          {
            item_price_id: 'Late-Cancellation-Fee-AUD',
          },
        ],
        auto_collection: 'on',
      })
      .request();

    return result;
  }

  async chargeForSingleClassPurchase(customerId: string) {
    const result = await this.chargebee.invoice
      .create_for_charge_items_and_charges({
        customer_id: customerId,
        item_prices: [
          {
            item_price_id: 'Single-Class-AUD',
          },
        ],
        auto_collection: 'on',
      })
      .request();

    return result;
  }

  async chargeForShopPurchase(
    customerId: string,
    priceId: string = 'Pronto-Grip-Socks-AUD',
  ) {
    const result = await this.chargebee.invoice
      .create_for_charge_items_and_charges({
        customer_id: customerId,
        item_prices: [
          {
            item_price_id: priceId,
          },
        ],
        auto_collection: 'on',
      })
      .request();

    return result;
  }

  async refund(invoiceId: string, amount: number, reason: RefundReasonCode): Promise<ChargebeeResult> {
    return await this.chargebee.invoice
      .refund(invoiceId, {
        refund_amount: amount,
        credit_note: {
          reason_code: reason
        }
      })
      .request();    
  }
}

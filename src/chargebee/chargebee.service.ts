import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateChargebeeInfoDto } from './dto/create-chargebee-info.dto';
import { ChargeBee } from 'chargebee-typescript';
import { Result } from 'chargebee-typescript/lib/result';
import { Subscription } from 'chargebee-typescript/lib/resources';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import {
  BillingAddressDto,
  CreateUserDto,
} from 'src/users/dto/create-user.dto';
import { UpdateUserDTO } from 'src/users/dto/update-user.dto';
import chargebeeSync from 'helpers/chargebee-sync';
import delay from 'src/helpers/delay';
import {
  ChargebeePlanPrice,
  UserWithoutSubs,
  SubscriptionCreateInfo,
  OrphanUser,
  SubscriptionList,
} from './types';
import { HomeStudio, Survey } from '@prisma/client';
import { AnalyticsService } from 'src/segment/analytics.service';
import * as fs from 'fs';

@Injectable()
export class ChargebeeService {

  private chargebee: ChargeBee;
  //private orphanUsers: OrphanUser[];

  constructor(
    private readonly prismaService: PrismaService,
    private readonly analyticsService: AnalyticsService,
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
      const country = await this.prismaService.country.findUnique({
        where: { name: 'Australia' },
      });

      await chargebeeSync(this.chargebee, country, this.prismaService);

      return { message: 'successfully sync with chargebee.' };
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
    }
  }

  async getChargebeeSubscripitons(option: any): Promise<SubscriptionList> {
    return await this.chargebee.subscription.list(option).request();
  }

  /* private getTypeOfAllAccess(
    chargebeeInfo: ChargebeePlanPrice[],
    priceIds: string[],
  ): string {
    const selectedPlan = chargebeeInfo.find(
      (item) =>
        item.price_id === priceIds.find((price) => !price.includes('Roaming')),
    );

    const isRoaming =
      selectedPlan.entitlements.includes('roaming') ||
      priceIds.find((price) => price.includes('Roaming'));

    if (isRoaming) {
      if (selectedPlan.entitlements.includes('roaming')) {
        return 'included';
      }
      return 'purchased';
    }
    return null;
  } */

 /*  async updateSubscriptions(
    nextOffset: any = null,
    recordsUpdated: number = 0,
    subscriptionInfo: SubscriptionCreateInfo = {
      usersWithoutSubs: [],
      chargebeeInfo: [],
      surveyId: '',
      studioId: '',
    },
    myConsole = console
  ) {
    const options: any = {
      limit: 100, // max
    };

    if (nextOffset) options.offset = nextOffset;

    const subscriptionsList = await this.chargebee.subscription
      .list(options)
      .request();

    const { usersWithoutSubs, chargebeeInfo, surveyId, studioId } = subscriptionInfo;

    await Promise.all(
      subscriptionsList.list.map(async (element: any) => {
        const subscription: Subscription = element.subscription;

        const subExists = await this.prismaService.subscription.findUnique({
          where: { chargebee_id: subscription.id },
        });

        const subscriptionItems = subscription.subscription_items;
        const hasInvalidItem = subscriptionItems.some((item: any) => {
          if (!item.item_price_id) {
            myConsole.log(
              `Invalid subscription data: Missing item_price_id. user chargebee_id: ${subscription?.customer_id}`,
            );
            return true;
          }
          return false;
        });


        if (subExists) {
          const data: any = {
            start_date: new Date(subscription.current_term_start * 1000),
          };

          if (subscription.next_billing_at) {
            data.next_billing_date = new Date(
              subscription.next_billing_at * 1000,
            );
          }

          if (subscription.current_term_end) {
            data.end_date = new Date(subscription.current_term_end * 1000);
          }
          
          // I know, it's a double negative to make an assertive statement. Please ignore it for now.
          if (!hasInvalidItem) {
            const priceIds: string[] = subscriptionItems.map(
              (item: any) => item.item_price_id,
            );

            if (priceIds.length) {
              data.price_ids = priceIds;
            }

            const itemPriceId: string = priceIds.find(
              (item) => !item.includes('Roaming'),
            );

            const { chargebeeInfo } = subscriptionInfo;

            const { item_id }: ChargebeePlanPrice = chargebeeInfo.find(
              (element: ChargebeePlanPrice) => element.price_id === itemPriceId,
            );

            if (!!item_id) {
              data.item = item_id;
            }

            data.all_access = this.getTypeOfAllAccess(
              chargebeeInfo,
              priceIds,
            );            
          }

          await this.prismaService.subscription.update({
            where: { chargebee_id: subscription.id },
            data,
          });

        } else {
          
           if(usersWithoutSubs.length){
            this.orphanUsers = usersWithoutSubs.map((element: UserWithoutSubs) => {
              
              if(element.chargebee_id === subscription?.customer_id){
                return {
                  user: element,
                  subscription: subscription
                }
              }
            });
          } 

          if (!chargebeeInfo.length) {
            return myConsole.log(
              `Invalid chargebeInfo. user chargebee_id: ${element.chargebee_id}`,
            );
          }

          if (usersWithoutSubs.length) {
            usersWithoutSubs.map(async (element: UserWithoutSubs) => {
              if (element.chargebee_id === subscription?.customer_id) {
                if (!element.email) {
                  return myConsole.log(
                    `User email not found! user chargebee_id: ${element.chargebee_id}`,
                  );
                }

                if (
                  !subscription ||
                  !Array.isArray(subscription.subscription_items) ||
                  subscription.subscription_items.length === 0
                ) {
                  return myConsole.log(
                    `Invalid subscription data: Missing or empty subscription_items. user chargebee_id: ${element.chargebee_id}`,
                  );
                }

                const billingPeriod: string = subscription.billing_period_unit;
                if (!billingPeriod) {
                  return myConsole.log(
                    `Invalid subscription data: Missing billing_period_unit. user chargebee_id: ${element.chargebee_id}`,
                  );
                }
               
                if (hasInvalidItem) {
                  return;
                }

                const priceIds: string[] = subscriptionItems.map(
                  (item: any) => item.item_price_id,
                );

                if (!subscription.current_term_start) {
                  return myConsole.log(
                    `Invalid subscription data: Missing current_term_start. user chargebee_id: ${element.chargebee_id}`,
                  );
                }
                const startDate: Date = new Date(
                  subscription.current_term_start * 1000,
                );

                if (!subscription.current_term_end) {
                  return myConsole.log(
                    `Invalid subscription data: Missing current_term_end. user chargebee_id: ${element.chargebee_id}`,
                  );
                }
                const endDate: Date = new Date(
                  subscription.current_term_end * 1000,
                );

                if (!subscription.next_billing_at) {
                  return myConsole.log(
                    `Invalid subscription data: Missing next_billing_at. user chargebee_id: ${element.chargebee_id}`,
                  );
                }
                const nextBillingDate: Date = new Date(
                  subscription.next_billing_at * 1000,
                );

                const itemPriceId: string = priceIds.find(
                  (item) => !item.includes('Roaming'),
                );

                const { item_id }: ChargebeePlanPrice = chargebeeInfo.find(
                  (element: ChargebeePlanPrice) =>
                    element.price_id === itemPriceId,
                );

                const allAccessType: string = this.getTypeOfAllAccess(
                  chargebeeInfo,
                  priceIds,
                );
                
                const subscriptionInfo =
                  await this.prismaService.subscription.create({
                    data: {
                      chargebee_id: subscription.id,
                      survey_id: surveyId,
                      studio_id: studioId,
                      user_id: element.user_id,
                      item: item_id,
                      price_ids: priceIds,
                      all_access: allAccessType,
                      start_date: startDate,
                      end_date: endDate,
                      next_billing_date: nextBillingDate,
                      billing_period: billingPeriod,
                    },
                    include: {
                      studio: true,
                      user: { include: { country: true } },
                      chargebee: true,
                    },
                  });

                const isRoaming = !!allAccessType;

                // Track subscription creation event
                await this.analyticsService.track(
                  'CREATE_SUB',
                  { userId: subscriptionInfo.user_id },
                  {
                    studio_id: subscriptionInfo.studio_id,
                    studio: subscriptionInfo.studio.name,
                    plan: subscriptionInfo.chargebee.name,
                    plan_cadence: subscription.billing_period,
                    all_access: isRoaming,
                    create_date: subscriptionInfo.created_at,
                    renewal_date: subscriptionInfo.end_date,
                    membership_start_date: subscriptionInfo.start_date,
                    country: subscriptionInfo.user.country.name,
                  },
                );
              }
            });
          }

        }
      }),
    );

    const recordsFetched = recordsUpdated + subscriptionsList.list.length;
    console.log(`Updated ${recordsFetched} records`);

    if (subscriptionsList.next_offset) {
      // wait 1 second to avoid rate limits
      console.log('Waiting 1 second...');
      await delay(1000);
      // Get next pages and sync data
      await this.updateSubscriptions(
        subscriptionsList.next_offset,
        recordsFetched,
      );
    }
  } */

/*   async syncSubscriptions(): Promise<any> {
    const myConsole = new console.Console(fs.createWriteStream('./syn_subs.txt'));
    try {
      const usersWithoutSubs: UserWithoutSubs[] = await this.prismaService
        .$queryRaw`
        SELECT 
            U.id as user_id,
            U.email,
            U.chargebee_id
            FROM 
              public."User" AS U
            LEFT JOIN
              public."Subscription" AS SUB ON U.id = SUB.user_id
            WHERE
              SUB.user_id IS NULL;
        `;

      const survey: Survey = await this.prismaService.survey.findFirst({
        where: { option: 'other' },
      });
      const studio: HomeStudio =
        await this.prismaService.homeStudio.findFirst();
      const chargebeeInfo: ChargebeePlanPrice[] = await this.findAll();

      const subscriptionInfo: SubscriptionCreateInfo = {
        usersWithoutSubs,
        chargebeeInfo,
        surveyId: survey.id,
        studioId: studio.id,
      };

      await this.updateSubscriptions(null, 0, subscriptionInfo);
      return { message: 'Successfully synced Subscriptions from Chargebee.' };
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
    }
  } */

  async getSubscriptionForCustomer(customerId: string) {
    const subscription = await this.chargebee.subscription
      .subscriptions_for_customer(customerId)
      .request();

    if (subscription.list?.length > 0) {
      return subscription.list[0].subscription;
    }

    return null;
  }

  async getAllUsers(
    myConsole = console,
    nextOffset: any = null,
    recordsUpdated: number = 0,
  ): Promise<any> {
    const options: any = {
      limit: 100, // max
    };
    const allCustomers = [];

    if (nextOffset) options.offset = nextOffset;

    const customerList = await this.chargebee.customer.list(options).request();

    const recordsFetched = recordsUpdated + customerList.list.length;
    myConsole.log(`Fetched ${recordsFetched} records`);

    allCustomers.push(customerList.list);

    if (customerList.next_offset) {
      // wait 1 second to avoid rate limits
      myConsole.log('Waiting 1 second...');
      await delay(1000);
      // Get next pages and sync data
      const nextPage = await this.getAllUsers(
        myConsole,
        customerList.next_offset,
        recordsFetched,
      );

      allCustomers.push(nextPage);
    }

    return allCustomers.flat();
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
      CT.entitlements,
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
      CI.meta_data,
      CT.entitlements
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
        prorate: false,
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
        prorate: false,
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

  async refundSingleClassPurchase(invoiceId: string, amount: number) {
    const result: Result = await this.chargebee.invoice
      .refund(invoiceId, {
        refund_amount: amount,
        credit_note: {
          reason_code: 'Other',
        },
      })
      .request();

    return result;
  }
}

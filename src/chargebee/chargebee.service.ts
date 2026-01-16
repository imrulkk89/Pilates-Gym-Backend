import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Country } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { ChargeBee, _customer, _payment_source } from 'chargebee-typescript';
import {
  Estimate as ChargebeeEstimate,
  Subscription as ChargebeeSubscription,
} from 'chargebee-typescript/lib/resources';
import type { _subscription } from 'chargebee-typescript/lib/resources/subscription';
import { Result } from 'chargebee-typescript/lib/result';
import { isSameSecond } from 'date-fns';
import chargebeeSync from 'helpers/chargebee-sync';
import { ChargebeeException } from 'src/common/decorators/chargebee-exception.decorator';
import {
  fromTimestampInSeconds,
  getAdjustedNbd,
  toTimestampInSeconds,
} from 'src/helpers/date-converters';
import delay from 'src/helpers/delay';
import { PrismaService } from 'src/prisma/prisma.service';
import { HomeStudioWithCountry } from 'src/studio/types';
import { PlanSetPriceWithPrice } from 'src/subscriptions/types/subscription';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  BillingAddressDto,
  CreateUserDto,
} from 'src/users/dto/create-user.dto';
import { UpdateUserDTO } from 'src/users/dto/update-user.dto';
import { legalEntityRegionMap } from './constants/legal-entity-fields';
import { CreateChargebeeInfoDto } from './dto/create-chargebee-info.dto';
import {
  chargebeeInvoiceEstimateParams,
  mapToChargebeeParams,
} from './helpers/chargebee-estimate-mapper.helper';
import {
  Address,
  ChargebeePlanPrice,
  ChargebeeRequestOptions,
  ChargebeeSubscriptionUpdateOptions,
  CreateInvoiceEstimateInput,
  CreateItemsEstimateInput,
  ShopItem,
  SubscriptionList,
} from './types';

type ChargebeeUpdateForItemsParams = _subscription.update_for_items_params;
type ChargebeeUpdateForItemsSubscriptionItemParams =
  _subscription.subscription_items_update_for_items_params;

@Injectable()
export class ChargebeeService {
  private chargebee: ChargeBee;
  private defaultGatewayAccountId: string;
  private gatewayIdCountryMap: Record<'AU' | 'NZ' | 'US' | 'SG', string>;

  constructor(
    private readonly prismaService: PrismaService,
    configService: ConfigService,
  ) {
    this.chargebee = new ChargeBee();
    this.chargebee.configure({
      site: configService.get('CHARGEBEE_SITE'),
      api_key: configService.get('CHARGEBEE_API_KEY'),
    });
    this.defaultGatewayAccountId = configService.get(
      'CHARGEBEE_DEFAULT_GATEWAY_ID',
    );
    this.gatewayIdCountryMap = {
      AU: configService.get('CHARGEBEE_GATEWAY_ID_AU'),
      NZ: configService.get('CHARGEBEE_GATEWAY_ID_NZ'),
      US: configService.get('CHARGEBEE_GATEWAY_ID_US'),
      SG: configService.get('CHARGEBEE_GATEWAY_ID_SG'),
    };
  }

  async sslTest(): Promise<any> {
    const sslTestChargebee = new ChargeBee();
    sslTestChargebee.configure({
      site: 'ssl-validation-test',
      api_key: 'test_abc',
    });
    return sslTestChargebee.customer.list().request();
  }

  private getGatewayIdForCountry(
    homeStudio: HomeStudioWithCountry,
  ): string | undefined {
    if (!homeStudio) {
      return this.defaultGatewayAccountId;
    }

    const countryCode = homeStudio?.country?.country_code?.toUpperCase();
    let gatewayId =
      this.gatewayIdCountryMap[
        countryCode as keyof typeof this.gatewayIdCountryMap
      ];

    if (!gatewayId && this.defaultGatewayAccountId) {
      gatewayId = this.defaultGatewayAccountId;
    }

    return gatewayId;
  }

  private getLegalEntityFieldsForCountry(
    countryCode?: Country['country_code'],
  ): Record<string, string> {
    if (!countryCode) return {};

    const legalEntityFields =
      legalEntityRegionMap[countryCode as keyof typeof legalEntityRegionMap];

    if (!legalEntityFields) return {};

    return legalEntityFields;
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

  async getChargebeeSubscriptions(options: any): Promise<SubscriptionList> {
    return await this.chargebee.subscription.list(options).request();
  }

  async getSubscriptionForCustomer(
    customerId: string,
  ): Promise<ChargebeeSubscription> {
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

  async findOrCreateCustomer(
    createCustomerDto: CreateUserDto,
    { homeStudio = null }: { homeStudio?: HomeStudioWithCountry } = {},
  ): Promise<any> {
    // Search for customer by email
    const existingCustomerList = await this.chargebee.customer
      .list({
        email: { is: createCustomerDto.email },
      })
      .request();

    // If exists, return customer
    if (existingCustomerList?.list?.length > 0) {
      const existingCustomer = existingCustomerList.list[0];

      if (existingCustomer?.customer?.email === createCustomerDto.email) {
        // Update card and return
        const cardResult = await this.updateUserCard(
          existingCustomer.customer.id,
          createCustomerDto,
          { homeStudio },
        );

        // Update HomeStudio - in case user changed studio between signup attempts
        await this.updateHomeStudioField(homeStudio?.name, {
          customerId: existingCustomer.customer.id,
        });

        return {
          customer: existingCustomer.customer,
          card: cardResult.payment_source.card,
        };
      }
    }

    // Otherwise, create customer

    // Tax inclusive regions do not collect billing address
    // Only country is supplied in this case, for Chargebee to identify the region
    const billingDetails =
      createCustomerDto.billing_address as BillingAddressDto;

    const billingAddress: BillingAddressDto = {
      country: billingDetails.country,
    };

    // If we collect the zip, it means we collect the entire billing address
    if (billingDetails.zip) {
      const billingNameParts = (billingDetails.full_name ?? '').split(' ');

      billingAddress.first_name =
        billingNameParts.length === 1
          ? billingNameParts[0]
          : billingNameParts.slice(0, -1).join(' ');

      if (billingNameParts.length > 1) {
        billingAddress.last_name =
          billingNameParts[billingNameParts.length - 1];
      }

      billingAddress.line1 = billingDetails.line1 ?? '';
      billingAddress.line2 = billingDetails.line2 ?? '';
      billingAddress.city = billingDetails.city ?? '';
      billingAddress.state = billingDetails.state ?? '';
      billingAddress.zip = billingDetails.zip ?? '';
    }

    const payload: _customer.create_params = {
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
    };

    // Add payment gateway, if it exists
    const gatewayId = this.getGatewayIdForCountry(homeStudio);

    if (gatewayId) {
      payload.card.gateway_account_id = gatewayId;
    }

    const legalEntityFields = this.getLegalEntityFieldsForCountry(
      homeStudio?.country?.country_code?.toUpperCase(),
    );

    const result = await this.chargebee.customer
      .create(payload)
      .param({
        cf_home_studio: homeStudio?.name,
        ...legalEntityFields,
      })
      .request();

    return result;
  }

  async updateCustomer(customerId: string, updateCustomerDto: UpdateUserDTO) {
    const result = await this.chargebee.customer
      .update(customerId, {
        email: updateCustomerDto.email,
        first_name: updateCustomerDto.first_name,
        last_name: updateCustomerDto.last_name,
      })
      .request();

    return result;
  }

  async createSubscription(
    chargebee_customer_id: string,
    subscriptionItems: any,
    couponIds: string[],
    startDate: Date = new Date(),
    trialEndDate: number = 0,
    { homeStudio = null }: { homeStudio?: HomeStudioWithCountry } = {},
  ): Promise<any> {
    const legalEntityFields = this.getLegalEntityFieldsForCountry(
      homeStudio?.country?.country_code?.toUpperCase(),
    );

    const result = await this.chargebee.subscription
      .create_with_items(chargebee_customer_id, {
        subscription_items: subscriptionItems,
        start_date: startDate.getTime() / 1000, // timestamp(UTC) in seconds
        trial_end: trialEndDate,
        coupon_ids: couponIds,
        shipping_address: {
          line1: homeStudio?.address_1,
          city: homeStudio?.city,
          state: homeStudio?.state.name,
          zip: homeStudio?.postal_code,
          country: homeStudio?.country.country_code,
        },
      })
      .param({
        cf_home_studio: homeStudio?.name,
        ...legalEntityFields,
      })
      .request();

    return result;
  }

  async findOrCreateSubscription(
    chargebee_customer_id: string,
    subscriptionItems: any,
    couponIds: string[],
    startDate: Date = new Date(),
    trialEndDate: number = 0,
    { homeStudio = null }: { homeStudio?: HomeStudioWithCountry } = {},
  ): Promise<any> {
    // Search for subscription by customer ID
    const existingSubscriptionList: SubscriptionList =
      await this.chargebee.subscription
        .list({
          customer_id: { is: chargebee_customer_id },
        })
        .request();

    // If exists, return customer
    if (existingSubscriptionList?.list?.length > 0) {
      // Loop through existing subs looking for active one
      let activeSubscription: null | ChargebeeSubscription = null;
      let index = 0;

      while (
        !activeSubscription &&
        index < existingSubscriptionList?.list?.length
      ) {
        const existingSubscription =
          existingSubscriptionList.list[index].subscription;

        if (existingSubscription.status === 'active') {
          activeSubscription = existingSubscription;
        }

        index++;
      }

      if (activeSubscription) {
        // Update HomeStudio and shipping address
        // In case user changed studio between signup attempts
        await this.updateHomeStudioField(homeStudio?.name, {
          subscriptionId: activeSubscription.id,
        });

        await this.updateShippingAddress(homeStudio, {
          subscriptionId: activeSubscription.id,
        });

        // Find invoice
        const invoice = await this.getLatestSubscriptionInvoice(
          activeSubscription.id,
        );

        return {
          subscription: activeSubscription,
          invoice,
        };
      }
    }

    // Otherwise, create subscription
    const result = await this.createSubscription(
      chargebee_customer_id,
      subscriptionItems,
      couponIds,
      startDate,
      trialEndDate,
      { homeStudio },
    );

    return result;
  }

  async updateShippingAddress(
    homeStudio: HomeStudioWithCountry,
    { subscriptionId }: { subscriptionId: string },
  ): Promise<void> {
    if (!homeStudio) return;

    await this.chargebee.subscription
      .update_for_items(subscriptionId, {
        shipping_address: {
          line1: homeStudio.address_1,
          city: homeStudio.city,
          state: homeStudio.state.name,
          zip: homeStudio.postal_code,
          country: homeStudio.country.country_code,
        },
      })
      .request();
  }

  async findAll(): Promise<ChargebeePlanPrice[]> {
    return await this.prismaService.$queryRaw`
    SELECT 
      CI.name, 
      CI.description, 
      CI.family_id, 
      CI.type, 
      CI.total_class, 
      CI.class_price, 
      CI.item_id,
      CT.id,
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
    LEFT JOIN public."Country" AS CO ON CT.country_id = CO.id
    WHERE CT.is_default = true;
    `;
  }

  async findPlan(priceId: string): Promise<ChargebeePlanPrice> {
    return await this.prismaService.$queryRaw`SELECT 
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
      LEFT JOIN public."Country" AS CO ON CT.country_id = CO.id
    WHERE CT.price_id = ${priceId};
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
    WHERE CT.is_default = true
    ORDER BY CI.order ASC;
  `;
  }

  async findAllPlansByRegionId(regionId: string): Promise<any[]> {
    try {
      const region = await this.prismaService.country.findUniqueOrThrow({
        where: { id: regionId },
      });
      const prices = await this.prismaService.chargebeeItem.findMany({
        where: { currency: region.currency, is_default: true },
        include: { chargebee: true },
      });

      return prices.map((price) => ({
        ...price,
        ...price.chargebee, // ChargebeeInfo data
      }));
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Plans: findAllPlansByRegionId')
        .captureException(error);

      // Alert the FE and prevent charges
      throw error;
    }
  }

  async findAllPlansByStudioId(studioId: string): Promise<any[]> {
    try {
      const studio = await this.prismaService.homeStudio.findUnique({
        where: { id: studioId },
      });

      const prices = await this.prismaService.planSetPrice.findMany({
        where: { plan_set_id: studio.plan_set_id },
        include: { price: { include: { chargebee: true } } },
      });

      return prices.map((planSetPrice) => ({
        ...planSetPrice,
        ...planSetPrice.price, // ChargebeeItem data
        ...planSetPrice.price.chargebee, // ChargebeeInfo data
      }));
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Plans: findAllPlansByStudioId')
        .captureException(error);

      // Alert the FE and prevent charges
      throw error;
    }
  }

  async findAllShopItems(userId: string): Promise<ShopItem[]> {
    return await this.prismaService.$queryRaw`
    SELECT DISTINCT ON (CT.price_id)
        CI.order,
        CI.id AS id,
        CI.name,
        CI.item_id,
        CT.price_id,
        CI.total_class,
        CI.class_price,
        CT.price,
        CT.tax,
        CT.period_unit,
        CI.meta_data
    FROM
        public."User" AS U
    JOIN LATERAL (
        SELECT S.studio_id
        FROM public."Subscription" AS S 
        WHERE S.user_id = U.id AND S.status != 'canceled'
        ORDER BY CASE WHEN S.status='active' THEN 0 ELSE 1 END, S.created_at DESC
        LIMIT 1
    ) AS S ON TRUE
    JOIN
        public."HomeStudio" AS HS ON HS.id = S.studio_id
    JOIN
        public."PlanSet" AS PS ON PS.id = HS.plan_set_id
    JOIN
        public."PlanSetPrice" AS PSP ON PSP.plan_set_id = PS.id
    JOIN
        public."ChargebeeItem" AS CT ON CT.id = PSP.price_id
    JOIN
        public."ChargebeeInfo" AS CI ON CI.item_id = CT.item
    WHERE
        CT.item = 'Pronto-Grip-Socks'
        AND U.id = ${userId}
        AND CI.status = 'active'
    ORDER BY
        CT.price_id, CI.order ASC;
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

  async getLatestSubscriptionInvoice(subscriptionId: string): Promise<any> {
    const result = await this.chargebee.invoice
      .list({
        limit: 1,
        subscription_id: { is: subscriptionId },
        'sort_by[desc]': 'date',
      })
      .request();

    if (result?.list?.length !== 0) {
      return result.list[0].invoice;
    }

    return null;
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

  async cancelSubscription(
    chargebee_subscription_id: string,
    currentStatus: string,
  ): Promise<any> {
    const options = { cancel_option: 'end_of_term' };

    if (currentStatus === SubscriptionStatus.FUTURE) {
      options.cancel_option = 'immediately';
    }

    const result = await this.chargebee.subscription
      .cancel_for_items(chargebee_subscription_id, options)
      .request();

    return result.subscription;
  }

  async instantCancelSubscription(
    chargebee_subscription_id: string,
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .cancel_for_items(chargebee_subscription_id, {
        end_of_term: false,
        credit_option_for_current_term_charges: 'prorate',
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

  async pauseSubscriptionInstantly(
    subscriptionId: string,
    resumeDate: number,
    { headers }: ChargebeeRequestOptions = {},
  ): Promise<ChargebeeSubscription> {
    const result: Result = await this.chargebee.subscription
      .pause(subscriptionId, {
        pause_option: 'immediately',
        resume_date: resumeDate,
      })
      .headers(headers)
      .request();

    return result.subscription;
  }

  async pauseSubscriptionSchedule(
    subscriptionId: string,
    pauseDate: number,
    resumeDate: number,
  ): Promise<ChargebeeSubscription> {
    const result: Result = await this.chargebee.subscription
      .pause(subscriptionId, {
        pause_option: 'specific_date',
        pause_date: pauseDate,
        resume_date: resumeDate,
      })
      .request();

    return result.subscription;
  }

  async removeScheduledPause(
    chargebee_subscription_id: string,
  ): Promise<ChargebeeSubscription> {
    const result = await this.chargebee.subscription
      .remove_scheduled_pause(chargebee_subscription_id)
      .request();

    return result.subscription;
  }

  @ChargebeeException()
  async reactivateCanceledSubs(
    chargebee_subscription_id: string,
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .remove_scheduled_cancellation(chargebee_subscription_id, {})
      .request();

    return result.subscription;
  }

  async reactivatePausedSubs(
    chargebee_subscription_id: string,
    { headers }: ChargebeeRequestOptions = {},
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .resume(chargebee_subscription_id, {
        resume_option: 'immediately',
      })
      .headers(headers)
      .request();

    return result.subscription;
  }

  @ChargebeeException()
  async updateSubscription(
    chargebee_subscription_id: string,
    subscriptionItems: Array<ChargebeeUpdateForItemsSubscriptionItemParams>,
    {
      applyAtTermEnd = false,
      forceTermReset = false,
      endTrial = false,
      couponIds = [],
    }: ChargebeeSubscriptionUpdateOptions = {},
  ): Promise<any> {

    const updateInfo: ChargebeeUpdateForItemsParams = {
        invoice_immediately: true,
        replace_items_list: true,
        prorate: false,
        end_of_term: applyAtTermEnd,
        subscription_items: subscriptionItems,
        force_term_reset: forceTermReset,
        trial_end: endTrial ? 0 : null,
      };

      if (couponIds.length) {
        updateInfo.replace_coupon_list = true;
        updateInfo.coupon_ids = couponIds;
      }

    const result = await this.chargebee.subscription
      .update_for_items(chargebee_subscription_id, updateInfo)
      .request();

    return result;
  }

  @ChargebeeException()
  async changeFutureSubscription(
    chargebee_subscription_id: string,
    subscriptionItems: any,
    couponIds?: string[]
  ): Promise<any> {

    const updateInfo: ChargebeeUpdateForItemsParams = {
      subscription_items: subscriptionItems,
      replace_items_list: true,
    }

    if(couponIds?.length){
      updateInfo.replace_coupon_list = true;
      updateInfo.coupon_ids = couponIds;
    }

    const result = await this.chargebee.subscription
      .update_for_items(chargebee_subscription_id, updateInfo)
      .request();

    return result;
  }

  async activateSubscription(
    subscriptionId: string,
    subscriptionItems: any,
    startDate: Date = new Date(),
    couponIds: string[] = [],
  ): Promise<any> {
    const result = await this.chargebee.subscription
      .update_for_items(subscriptionId, {
        invoice_immediately: true,
        force_term_reset: true,
        subscription_items: subscriptionItems,
        coupon_ids: couponIds,
        replace_items_list: true,
        replace_coupon_list: true,
        reactivate: true,
        reactivate_from: startDate.getTime() / 1000, // timestamp(UTC) in seconds
      })
      .request();

    return result;
  }

  async updateHomeStudioField(
    homeStudio: string,
    {
      customerId = null,
      subscriptionId = null,
    }: { customerId?: string; subscriptionId?: string } = {},
  ) {
    try {
      if (customerId) {
        await this.chargebee.customer
          .update(customerId)
          .param({ cf_home_studio: homeStudio })
          .request();
      }

      if (subscriptionId) {
        await this.chargebee.subscription
          .update_for_items(subscriptionId)
          .param({ cf_home_studio: homeStudio })
          .request();
      }
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Chargebee Error: Update home studio')
        .captureException(error);
    }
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

  async updateUserCard(
    customerId: string,
    cardInfo: UpdateUserDTO,
    { homeStudio = null }: { homeStudio?: HomeStudioWithCountry } = {},
  ) {
    const gatewayId = this.getGatewayIdForCountry(homeStudio);

    const payload: _payment_source.create_card_params = {
      replace_primary_payment_source: true,
      customer_id: customerId,
      card: {
        number: cardInfo.card_no,
        cvv: cardInfo.card_cvv,
        expiry_month: cardInfo.card_exp_month,
        expiry_year: cardInfo.card_exp_year,
      },
    };

    if (gatewayId) {
      payload.card.gateway_account_id = gatewayId;
    }

    const result = await this.chargebee.payment_source
      .create_card(payload)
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

  async findByPriceVersionId(priceId: string, price: number) {
    return this.prismaService.chargebeeItem.findUnique({
      where: {
        price_version_id: {
          price_id: priceId,
          price: price,
        },
      },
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

  async getPlanSetPrice(customerId: string, priceId: string) {
    try {
      const user = await this.prismaService.user.findUnique({
        where: { chargebee_id: customerId },
        include: {
          subscription: { include: { studio: true } },
        },
      });

      return await this.prismaService.planSetPrice.findFirst({
        where: {
          plan_set_id: user.subscription.studio.plan_set_id,
          price: {
            price_id: priceId,
          },
        },
        include: { price: true },
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Plans: getPlanSetPrice')
        .captureException(error);

      // Alert the FE and prevent charges
      throw error;
    }
  }

  async getPricesFromPlanSet(planSetId: string, priceIds: string[]) {
    try {
      return await this.prismaService.planSetPrice.findMany({
        where: {
          plan_set_id: planSetId,
          price: {
            price_id: { in: priceIds },
          },
        },
        include: { price: { include: { chargebee: true } } },
      });
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Plans: getPricesFromPlanSet')
        .captureException(error);

      // Alert the FE and prevent charges
      throw error;
    }
  }

  getItemPriceIdFromPlanSet(planSetPrice: PlanSetPriceWithPrice) {
    return {
      item_price_id: planSetPrice.price.price_id,
      quantity: 1,
      unit_price: planSetPrice.price.price,
    };
  }

  @ChargebeeException()
  async createCharge(
    customerId: string,
    priceId: string,
    chargeDetails: {
      autoCollection?: 'on' | 'off';
      shippingAddress?: Address;
    } = {
      autoCollection: 'on',
      shippingAddress: null,
    },
  ) {
    const planSetPrice = await this.getPlanSetPrice(customerId, priceId);
    if (!planSetPrice) {
      throw new HttpException(
        `Plan set price not configured for ${priceId}`,
        HttpStatus.BAD_REQUEST,
      );
    }
    const result = await this.chargebee.invoice
      .create_for_charge_items_and_charges({
        customer_id: customerId,
        item_prices: [this.getItemPriceIdFromPlanSet(planSetPrice)],
        auto_collection: chargeDetails.autoCollection,
        shipping_address: chargeDetails.shippingAddress,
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

  async adjustNextBillingDate(
    chargebeeId: string,
    nextBillingDate: Date,
    endDate: Date,
    timezone: string,
    { isTrial = false }: { isTrial?: boolean } = {},
  ): Promise<{ next_billing_date: Date; end_date: Date }> {
    let next_billing_date = nextBillingDate;
    let end_date = endDate;

    const adjustedNbd = getAdjustedNbd(nextBillingDate, timezone);

    if (!isSameSecond(nextBillingDate, adjustedNbd)) {
      const { subscription: updatedChargebeeSub } =
        await this.updateNextBillingDate(
          chargebeeId,
          toTimestampInSeconds(adjustedNbd),
        );

      next_billing_date = fromTimestampInSeconds(
        updatedChargebeeSub.next_billing_at,
      );
      end_date = fromTimestampInSeconds(updatedChargebeeSub.current_term_end);

      if (isTrial) {
        end_date = fromTimestampInSeconds(updatedChargebeeSub.trial_end);
      }
    }

    return { next_billing_date, end_date };
  }

  async updateNextBillingDate(
    subscriptionId: string,
    nextBillingDate: number,
  ): Promise<Result> {
    return await this.chargebee.subscription
      .change_term_end(subscriptionId, {
        term_ends_at: nextBillingDate,
        prorate: false,
      })
      .request();
  }

  async getCurrentTimeMachine() {
    return await this.chargebee.time_machine.retrieve('delorean').request();
  }

  async getSubscriptionById(
    chargebeeId: string,
  ): Promise<ChargebeeSubscription> {
    const result: Result = await this.chargebee.subscription
      .retrieve(chargebeeId)
      .request();

    return result.subscription;
  }

  async cancelSubscriptionScheduledChanges(
    subscriptionId: string,
  ): Promise<ChargebeeSubscription> {
    return await this.chargebee.subscription
      .remove_scheduled_changes(subscriptionId)
      .request();
  }

  /**
   * Preview creating a new subscription (PC 2.0: items)
   * Returns prices, taxes, next billing date, etc. without creating anything.
   */
  async estimateCreateSubscriptionForItems(input: CreateItemsEstimateInput) {
    // subscription_items, coupon_ids, billing_address, currency_code, etc.
    const params = mapToChargebeeParams(input);

    const { estimate } = await this.chargebee.estimate
      .create_sub_item_estimate(params as any) // no customerId here
      .request();

    return estimate;
  }

  @ChargebeeException()
  async getSubscriptionEstimate(
    subscriptionId: string,
  ): Promise<ChargebeeEstimate> {
    const { estimate } = await this.chargebee.estimate
      .renewal_estimate(subscriptionId)
      .request();

    return estimate;
  }

  @ChargebeeException()
  async getSingleItemEstimate(input: CreateInvoiceEstimateInput) {
    const params = chargebeeInvoiceEstimateParams(input);

    const { estimate } = await this.chargebee.estimate
      .create_invoice_for_items(params)
      .request();

    return estimate;
  }

  @ChargebeeException()
  async getAddonEstimate(
    subscriptionId: string,
    addonItem: { item_price_id: string; quantity: number; unit_price?: number },
    couponIds?: Array<string>,
    shippingAddress?: Address,
  ): Promise<ChargebeeEstimate> {
    const { estimate } = await this.chargebee.estimate
      .update_subscription_for_items({
        subscription: { id: subscriptionId },
        subscription_items: [addonItem],
        coupon_ids: couponIds && couponIds.length > 0 ? couponIds : [],
        ...(shippingAddress ? { shipping_address: shippingAddress } : {}),
        prorate: false, // prorate is basically a discounted price to avoid charging a user full price for something they added midway through their subscription
        // We have usually tried to avoid pro-rata charges in our app, because it has caused confusion / issues in the past.
      })
      .request();

    return estimate;
  }


  @ChargebeeException()
  async removeCoupons(subscriptionId: string): Promise<ChargebeeSubscription> {
    const { subscription } = await this.chargebee.subscription
      .remove_coupons(subscriptionId)
      .request();

    return subscription;
  }
}

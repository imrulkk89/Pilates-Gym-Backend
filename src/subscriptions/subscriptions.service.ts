import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PriceType,
  Prisma,
  ScheduledJobType,
  Subscription,
  SubscriptionItem
} from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { Estimate as ChargebeeEstimate } from 'chargebee-typescript/lib/resources';
import { plainToInstance } from 'class-transformer';
import {
  addMinutes,
  addMonths,
  endOfDay,
  format,
  startOfDay,
  subDays,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { DoorAccessService } from 'src/door-access/door-access.service';
import { fromTimestampInSeconds } from 'src/helpers/date-converters';
import { InvoiceService } from 'src/invoice/invoice.service';
import { withRegionalKisiGuard } from 'src/kisi/helpers/kisi-guard.helper';
import { KisiService } from 'src/kisi/kisi.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SegmentEventNames } from 'src/segment/common/events';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { planLabelMapper } from './constants';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { ReactivateWithCouponDto } from './dto/reactivate-with-coupon.dto';
import {
  BillDetailsDto,
  SubscriptionItemDto,
  SubscriptionResponseDto,
} from './dto/response/subscription-response.dto';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';
import { getNextBillingAmount } from './helpers';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from './repository/subscription.repository.interface';
import { PlanSetPriceWithInfo } from './types/subscription';
import { SubscriptionStatus } from './types/subscriptionStatus';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly analyticsService: AnalyticsService,
    private readonly kisiService: KisiService,
    private readonly invoiceService: InvoiceService,
    private readonly configService: ConfigService,
    private readonly socketLabsService: SocketlabsService,
    private readonly schedulerService: SchedulerService,
    private readonly doorAccessService: DoorAccessService,
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {}

  async create(
    chargebeeId: string,
    chargebeeSubscription: any,
    billingPeriod: string,
    startDate: Date,
    endDate: Date,
    nextBillingDate: Date,
    allAccessType: string | null,
    creditStartDate: Date,
    creditEndDate: Date,
    userData: Partial<CreateUserDto>,
    chargebeeInvoice: any,
  ): Promise<Subscription> {
    try {
      const couponEndDate: Date | null =
        await this.subscriptionRepository.calculateCouponEndDate(
          userData?.coupon,
          startDate,
        );
      
      //----- new code start -----
      /*

      // All line-items have the same tax rate, so we can use the first one
      let taxRate = chargebeeInvoice?.line_items?.[0]?.tax_rate ?? null;
      let subTotal = chargebeeInvoice?.sub_total ?? null;
      let total = chargebeeInvoice?.total ?? null;

      // Convert to Prisma.Decimal if not null - keep 0 as a valid value
      taxRate =
        taxRate !== null && taxRate !== undefined
          ? new Prisma.Decimal(taxRate)
          : null;

      // To get Tax for future members, we need to use the estimates API
      // as future/trial members don't have invoices on signup
      if (!chargebeeInvoice?.id) {
        const estimate =
          await this.chargebeeService.getSubscriptionEstimate(chargebeeId);

        if (estimate) {
          const invoiceEstimate = estimate?.invoice_estimate;

          taxRate = invoiceEstimate?.line_items?.[0]?.tax_rate ?? null;
          // Convert to Prisma.Decimal if not null - keep 0 as a valid value
          taxRate =
            taxRate !== null && taxRate !== undefined
              ? new Prisma.Decimal(taxRate)
              : null;
          subTotal = invoiceEstimate?.sub_total ?? null;
          total = invoiceEstimate?.total ?? null;
        }
      } */
      const userCountry = await this.prismaService.country.findUnique({
        where: {
          id: userData.country_id,
        },
      });  
      const isBillingAddressRequired = userCountry?.require_billing_address ?? false;  
        
       const nextBillEstiamte = await this.getNextBillingDetails(chargebeeId, isBillingAddressRequired);
       const taxRate = nextBillEstiamte.tax_rate;
       const subTotal = nextBillEstiamte.sub_total;
       const total = nextBillEstiamte.total;

      //----- new code end ---

      const subscription = await this.prismaService.subscription.create({
        data: {
          chargebee_id: chargebeeId,
          survey_id: userData.survey_id,
          studio_id: userData.studio_id,
          user_id: userData.id,
          item: userData.item,
          price_ids: userData.price_ids,
          all_access: allAccessType,
          start_date: startDate,
          end_date: endDate,
          credit_start_date: creditStartDate,
          credit_end_date: creditEndDate,
          next_billing_date: nextBillingDate,
          billing_period: billingPeriod,
          tax_rate: taxRate,
          sub_total: subTotal,
          total,
          coupon:
            userData?.coupon && userData.coupon.length ? userData.coupon : null,
          coupon_applied_at: userData?.coupon ? startDate : null,
          coupon_expire_at: couponEndDate,
          status: chargebeeSubscription.status ?? SubscriptionStatus.ACTIVE,
          initial_status:
            chargebeeSubscription.status ?? SubscriptionStatus.ACTIVE,
          trial_at_signup: !!userData.inviter_id,
          future_at_signup:
            chargebeeSubscription.status === SubscriptionStatus.FUTURE,
        },
        include: {
          studio: { include: { capacity_settings: true } },
          user: {
            include: {
              country: true,
              inviter: { select: { invite_flow_type: true } },
            },
          },
          chargebee: true,
          coupon_details: true,
        },
      });

      const isRoaming = !!allAccessType;

      // Track subscription creation event
      try {
        const properties: any = {
          studio_id: userData.studio_id,
          studio: subscription.studio.name,
          studio_opening_date:
            subscription.studio.capacity_settings.launch_date,
          plan: subscription.chargebee.name,
          plan_cadence: subscription.billing_period,
          all_access: isRoaming,
          create_date: subscription.created_at,
          renewal_date: subscription.next_billing_date,
          membership_start_date: subscription.start_date,
          country: subscription.user.country.name,
          is_free_trial: subscription.status === SubscriptionStatus.IN_TRIAL,
          membership_status: subscription.status,
          invite_flow_type: userData.invite_flow_type ?? null,
        };

        await this.analyticsService.track(
          SegmentEventNames.CREATE_SUB,
          { userId: userData.id },
          properties,
        );

        // Track free trial start event
        if (subscription.status === SubscriptionStatus.IN_TRIAL) {
          const freeTrialEventProperties: any = {
            studio_id: userData.studio_id,
            studio: subscription.studio.name,
            all_access: isRoaming,
            create_date: subscription.created_at,
            membership_start_date: subscription.start_date,
            country: subscription.user.country.name,
            invite_flow_type: userData.invite_flow_type ?? null,
          };

          await this.analyticsService.track(
            SegmentEventNames.START_FREE_TRIAL,
            { userId: userData.id },
            freeTrialEventProperties,
          );
        }

        if (userData?.coupon?.length) {
          // Add coupon event properties
          if (subscription.coupon_details.period) {
            const duration = subscription.coupon_details.period;
            properties.coupon_duration_in_months =
              subscription.coupon_details.period_unit === 'month'
                ? duration
                : duration * 12;
          }

          await this.analyticsService.track(
            SegmentEventNames.COUPON_APPLIED_ON_SIGNUP,
            { userId: userData.id },
            {
              ...properties,
              coupon_ID: subscription.coupon_details.chargebee_id,
              percentage_discount: subscription.coupon_details.discount_value,
            },
          );
        }
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Signup - Segment error')
          .captureException(error);
      }

      return subscription;
    } catch (error) {
      console.error(error);
      Sentry.captureException(error);

      throw error;
    }
  }

  async createSubscriptionItems(
    subscriptionId: string,
    prices: PlanSetPriceWithInfo[],
  ): Promise<void> {
    await this.prismaService.subscriptionItem.createMany({
      data: prices.map((planSetPrice) => ({
        price_id: planSetPrice.price_id,
        subscription_id: subscriptionId,
        type: PriceType[planSetPrice.price.chargebee.type.toUpperCase()],
      })),
    });
  }

  async findByUserId(userId: string): Promise<SubscriptionResponseDto> {
    let result: any = await this.subscriptionRepository.getSubscriptionByUserId(
      userId,
      {
        include: {
          studio: {
            include: {
              booking_settings: true,
              capacity_settings: true,
              state: true,
            },
          },
          user: { include: { country: {
            include: { door_access_provider: true }
          } } },
          chargebee: { include: { item_details: true } },
          subscription_items: {
            include: {
              price: {
                include: { chargebee: true },
              },
            },
            where: { removed_at: null },
          },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
          coupon_details: true,
        },
      },
    );

    const isBillingAddressRequired = result?.user?.country?.require_billing_address ?? false;
    let billDetails: BillDetailsDto;
    
    if (result?.next_billing_details) {
      const nextBill = await this.getNextBillingDetails(result.chargebee_id, isBillingAddressRequired);
      // Map getNextBillingDetails output to BillDetailsDto format
      billDetails = {
        amount: nextBill.line_item_cost ?? 0,
        period: result.billing_period ?? 'month',
        isRoaming: nextBill.is_roaming_enable ?? false,
        isNextRoaming: nextBill.is_roaming_next ?? false,
        roamingPrice: 0, // Not available from getNextBillingDetails
        nextBill: nextBill.total ?? 0,
        salesTax: nextBill.sales_tax?.toString(),
        discountPrice: nextBill.discounted_price?.toString(),
        totalDiscount: nextBill.coupon_discount?.toString(),
      };
    } else {
      billDetails = getNextBillingAmount(result);
    }
    result = { ...result, bill_details: billDetails };

    // normalize and coerce DB Decimal|null|undefined -> number|null
    const tr = result?.tax_rate;
    result.tax_rate = tr === null || tr === undefined ? null : Number(tr);
    
    const st = result?.sub_total;
    result.sub_total = st === null || st === undefined ? null : Number(st);
    
    const t = result?.total;
    result.total = t === null || t === undefined ? null : Number(t);

    return plainToInstance(SubscriptionResponseDto, result, {
      excludeExtraneousValues: true,
    });
  }

  async findAll(): Promise<Subscription[]> {
    return await this.prismaService.subscription.findMany({
      include: {
        studio: true,
        user: true,
        chargebee: true,
        subscription_items: {
          include: { price: { include: { chargebee: true } } },
          where: { removed_at: null },
        },
      },
    });
  }

  async getCouponEndDate(userId: string): Promise<Date> {
    try {
      const subscription = await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        include: { coupon_details: true },
      });

      if (!subscription) {
        throw new HttpException(
          'Subscription not found!',
          HttpStatus.BAD_REQUEST,
        );
      }

      return await this.subscriptionRepository.calculateCouponEndDate(
        subscription.coupon,
        subscription.coupon_applied_at,
      );
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Subscriptions: Coupon End Date')
        .captureException(error);
      throw error; // Alert frontend
    }
  }

  async cancelSubscription(
    userId: string,
    cancelSubscriptionDto: CancelSubscriptionDto,
  ): Promise<Subscription> {
    try {
      const currentSubscription = await this.findByUserId(userId);

      const isFutureSub =
        currentSubscription.status === SubscriptionStatus.FUTURE;

      await this.chargebeeService.cancelSubscription(
        currentSubscription.chargebee_id,
        currentSubscription.status,
      );

      const updatedStatus = isFutureSub
        ? SubscriptionStatus.CANCELED
        : SubscriptionStatus.NON_RENEWING;

      const updatedSubscription = await this.prismaService.subscription.update({
        where: { id: currentSubscription.id },
        data: {
          status: updatedStatus,
          scheduled_changes: {
            deleteMany: {},
          },
        },
        include: {
          studio: {
            include: {
              booking_settings: true,
              capacity_settings: true,
            },
          },
          user: {
            include: {
              country: true,
              inviter: { select: { invite_flow_type: true } },
            },
          },
          chargebee: { include: { item_details: true } },
          subscription_items: {
            include: { price: { include: { chargebee: true } } },
            where: { removed_at: null },
          },
          scheduled_changes: true,
        },
      });

      // Remove any scheduled changes - handles member initiated cancellations
      await this.prismaService.scheduledSubscriptionChange.deleteMany({
        where: { subscription_id: updatedSubscription.id },
      });

      try {
        const eventName = isFutureSub
          ? SegmentEventNames.MEMBER_CANCELLED
          : SegmentEventNames.MEMBER_SCHEDULED_CANCEL;

        await this.analyticsService.track(
          eventName,
          { userId },
          {
            studio_id: updatedSubscription.studio_id,
            studio: updatedSubscription.studio.name,
            plan: updatedSubscription.chargebee.name,
            plan_cadence: updatedSubscription.billing_period,
            all_access: !!updatedSubscription?.all_access,
            scheduled_cancel_date: isFutureSub
              ? new Date()
              : updatedSubscription.end_date,
            membership_cancel_date: isFutureSub
              ? new Date()
              : updatedSubscription.end_date,
            membership_end_date: updatedSubscription.end_date,
            membership_start_date: updatedSubscription.start_date,
            country: updatedSubscription.user.country.name,
            cancellation_reason: cancelSubscriptionDto.cancellation_reason,
            cancellation_sub_reason:
              cancelSubscriptionDto.cancellation_sub_reason,
            cancellation_free_text:
              cancelSubscriptionDto.cancellation_free_text,
            future_member: isFutureSub,
            is_free_trial:
              currentSubscription.status === SubscriptionStatus.IN_TRIAL,
          },
        );

        if (currentSubscription.status === SubscriptionStatus.IN_TRIAL) {
          await this.analyticsService.track(
            SegmentEventNames.FREE_TRIAL_CANCEL,
            { userId },
            {
              studio_id: updatedSubscription.studio_id,
              studio: updatedSubscription.studio.name,
              all_access: !!updatedSubscription?.all_access,
              scheduled_cancel_date: updatedSubscription.end_date,
              membership_cancel_date: updatedSubscription.end_date,
              membership_end_date: updatedSubscription.end_date,
              membership_start_date: updatedSubscription.start_date,
              country: updatedSubscription.user.country?.name,
              is_free_trial: true,
              invite_flow_type:
                updatedSubscription.user?.inviter?.invite_flow_type ?? null,
            },
          );
        }

        // Update user-level membership status in Segment identify
        await this.analyticsService.identify(userId, {
          membership_status: updatedStatus,
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Segment Error')
          .captureException(error);
      }

      return updatedSubscription;
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Cancel Subscription')
        .captureException(error);

      // Re-throw error to alert the FE
      throw error;
    }
  }

  async reactivateCanceledSubs(
    userId: string,
    chargebeeId: string,
  ): Promise<Subscription> {
    try {
      const chargebeeResult =
        await this.chargebeeService.reactivateCanceledSubs(chargebeeId);

      const userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          activated_date: chargebeeResult.activated_at
            ? new Date(chargebeeResult.activated_at * 1000)
            : null,
          next_billing_date: new Date(chargebeeResult.next_billing_at * 1000),
          status: chargebeeResult.status,
        },
        include: {
          studio: true,
          chargebee: { include: { item_details: true } },
          subscription_items: {
            include: { price: { include: { chargebee: true } } },
            where: { removed_at: null },
          },
          user: { include: { country: true } },
        },
      });

      const isRoaming = !!userSubscription?.all_access;

      try {
        await this.analyticsService.track(
          'UNDO_CANCEL_SUB',
          { userId },
          {
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            plan_cadence: userSubscription.billing_period,
            all_access: isRoaming,
            // TODO: Track cancel date on Subscription
            // cancel_date: userSubscription.cancel_date,
            activated_date: userSubscription.activated_date,
            membership_end_date: userSubscription.end_date,
            membership_start_date: userSubscription.start_date,
            country: userSubscription.user.country.name,
            is_free_trial:
              userSubscription.status === SubscriptionStatus.IN_TRIAL,
          },
        );

        // Update user-level membership status in Segment identify
        await this.analyticsService.identify(userId, {
          membership_status: SubscriptionStatus.ACTIVE,
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Segment Error')
          .captureException(error);
      }

      return userSubscription;
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Reactivate Cancelled Subscription')
        .captureException(error);

      // Re-throw error to alert the FE
      throw error;
    }
  }

  // Only used for changing studio - perhaps a better name is needed
  async update(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    // Find original subscription to compare
    const originalsubscription =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: { studio: true },
      });

    // Clone and remove is_admin_action field from DTO
    const updateData = { ...subscriptionData };
    delete updateData.is_admin_action;

    const updatedSubscription = await this.prismaService.subscription.update({
      where: { user_id: userId },
      data: updateData,
      include: {
        studio: true,
        user: { include: { country: {
          include: { door_access_provider: true }
        } } },
        chargebee: { include: { item_details: true } },
      },
    });

    let eventName = 'CHANGE_SUB';

    const isRoaming = !!updatedSubscription.all_access;

    const properties: any = {
      studio_id: updatedSubscription.studio_id,
      studio: updatedSubscription.studio.name,
      plan: updatedSubscription.chargebee.name,
      plan_cadence: updatedSubscription.billing_period,
      all_access: isRoaming,
      renewal_date: updatedSubscription.next_billing_date,
      membership_start_date: updatedSubscription.start_date,
      country: updatedSubscription.user.country.name,
    };

    if (subscriptionData.studio_id) {
      // Update chargebee custom field
      await this.chargebeeService.updateHomeStudioField(
        updatedSubscription.studio.name,
        {
          customerId: updatedSubscription.user.chargebee_id,
          subscriptionId: updatedSubscription.chargebee_id,
        },
      );

      eventName = 'CHANGE_HOME_STUDIO';
      properties.old_studio = originalsubscription.studio.name;

      // Update user-level home studio in Segment identify
      try {
        await this.analyticsService.identify(userId, {
          home_studio: updatedSubscription.studio.name,
          home_studio_timezone: updatedSubscription.studio?.timezone,
          membership_status: updatedSubscription.status,
          plan_cadence: updatedSubscription.billing_period,
          plan: updatedSubscription.chargebee.name,
          renewal_date: updatedSubscription.next_billing_date,
          all_access: !!updatedSubscription.all_access,
        });
      } catch (error) {
        Sentry.captureException(error);
      }

      // Update Kisi Group access on studio change (for non-all-access members)
      if (!isRoaming) {
        try {
          await withRegionalKisiGuard(updatedSubscription.user, async () => {
            await this.kisiService.updateRoles(updatedSubscription.user.kisi_id, {
              allAccess: false,
              group_id: parseInt(updatedSubscription.studio.kisi_group_id),
            });
          });
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Update Subscription - Kisi error')
            .captureException(error);
        }
      }
    }

    try {
      await this.analyticsService.track(eventName, { userId }, properties);
    } catch (error) {
      Sentry.captureException(error);
    }

    return await this.findByUserId(userId);
  }

  async addRoaming(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: { studio: true },
      });

    // Throw if user already has roaming
    if (userSubscription.all_access) {
      throw new HttpException(
        'This Subscription already includes the All-Access add-on',
        HttpStatus.BAD_REQUEST,
      );
    }

    const prices = await this.chargebeeService.getPricesFromPlanSet(
      userSubscription.studio.plan_set_id,
      subscriptionData.price_ids,
    );

    const subscriptionItems = prices.map((studioPrice) =>
      this.chargebeeService.getItemPriceIdFromPlanSet(studioPrice),
    );

    try {
      // Update chargebee
      const { subscription } = await this.chargebeeService.updateSubscription(
        subscriptionData.chargebee_id,
        subscriptionItems,
      );

      const newPriceIds = subscription.subscription_items.map(
        (element: any) => element.item_price_id,
      );

      const allAccessPriceId: string = newPriceIds.find((price: string) =>
        price.includes('Roaming'),
      );
      const allAccessPrice = await this.prismaService.planSetPrice.findFirst({
        where: {
          plan_set_id: userSubscription.studio.plan_set_id,
          price: {
            price_id: allAccessPriceId,
          },
        },
      });

      await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
          all_access: 'purchased',
          subscription_items: {
            create: {
              price_id: allAccessPrice.price_id,
              type: PriceType.ADDON,
            },
          },
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
          subscription_items: {
            include: {
              price: {
                include: { chargebee: true },
              },
            },
            where: { removed_at: null },
          },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
          coupon_details: true,
        },
      });

      userSubscription = await this.findByUserId(userId);

      // Update Kisi access groups to all-access
      try {
        await withRegionalKisiGuard(userSubscription.user, async () => {
          await this.kisiService.updateRoles(userSubscription.user.kisi_id, {
            allAccess: true,
          });
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Add Roaming - Kisi error')
          .captureException(error);
      }

      // Track event
      try {
        await this.analyticsService.track(
          'ADD_ALL_ACCESS',
          { userId },
          {
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            plan_cadence: userSubscription.billing_period,
            all_access: false,
            renewal_date: userSubscription.next_billing_date,
            membership_start_date: userSubscription.start_date,
            country: userSubscription.user.country.name,
          },
        );

        // Update user-level membership plan in Segment identify immediately
        await this.analyticsService.identify(userId, {
          plan: userSubscription.chargebee.name,
          all_access: true,
          home_studio: userSubscription.studio.name,
          home_studio_timezone: userSubscription.studio?.timezone,
          membership_status: userSubscription.status,
          plan_cadence: userSubscription.billing_period,
          renewal_date: userSubscription.next_billing_date,
          renewal_amount: userSubscription.bill_details.nextBill,
        });
      } catch (error) {
        Sentry.captureException(error);
      }

      return userSubscription;
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);

      throw error;
    }
  }

  async removeRoaming(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    const userSubscription = await this.findByUserId(userId);

    // Throw if the user already removed roaming
    if (
      userSubscription.scheduled_changes.find(
        (change) => change.old_item === 'Roaming',
      )
    ) {
      throw new HttpException(
        'This Subscription is already scheduled to remove the All-Access add-on',
        HttpStatus.BAD_REQUEST,
      );
    }

    const prices = await this.chargebeeService.getPricesFromPlanSet(
      userSubscription.studio.plan_set_id,
      subscriptionData.price_ids,
    );

    const subscriptionItems = prices.map((studioPrice) =>
      this.chargebeeService.getItemPriceIdFromPlanSet(studioPrice),
    );

    const chargebeeInfo = await this.chargebeeService.findAll();

    const removedPriceId = userSubscription.price_ids.find(
      (item) => !subscriptionData.price_ids.includes(item),
    );

    const removedData = chargebeeInfo.find(
      (item) => item.price_id === removedPriceId,
    );

    const removedPrice = userSubscription.subscription_items.find(
      (item: SubscriptionItemDto) => item.type === PriceType.ADDON,
    );

    try {
      // Update chargebee
      await this.chargebeeService.updateSubscription(
        subscriptionData.chargebee_id,
        subscriptionItems,
        {
          applyAtTermEnd: userSubscription.status !== SubscriptionStatus.FUTURE,
        },
      );

      // Create scheduled subscription change record in DB if not a future subscription
      if (userSubscription.status !== SubscriptionStatus.FUTURE) {
        await this.prismaService.scheduledSubscriptionChange.create({
          data: {
            old_item: removedData.item_id,
            old_price_id: removedPrice.id,
            effective_date: userSubscription.next_billing_date,
            subscription_id: userSubscription.id,
          },
        });
      }

      // Remove roaming from subscription_items and priceIds if future subscription
      if (userSubscription.status === SubscriptionStatus.FUTURE) {
        if (removedPrice) {
          await this.prismaService.subscriptionItem.update({
            where: { id: removedPrice?.id },
            data: { removed_at: new Date() },
          });
        }

        const newPriceIds = userSubscription.price_ids.filter(
          (priceId: string) => !priceId.includes('Roaming'),
        );

        await this.prismaService.subscription.update({
          where: { id: userSubscription.id },
          data: { price_ids: newPriceIds, all_access: null },
        });
      }
    } catch (error) {
      throw error;
    }

    // Track event
    try {
      await this.analyticsService.track(
        'REMOVE_ALL_ACCESS',
        { userId },
        {
          studio_id: userSubscription.studio_id,
          studio: userSubscription.studio.name,
          plan: userSubscription.chargebee.name,
          plan_cadence: userSubscription.billing_period,
          all_access: false,
          renewal_date: userSubscription.next_billing_date,
          membership_start_date: userSubscription.start_date,
          country: userSubscription.user.country.name,
          future_member: userSubscription.status === SubscriptionStatus.FUTURE,
        },
      );
    } catch (error) {
      Sentry.captureException(error);
    }

    return await this.findByUserId(userId);
  }

  async upgradePlan(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          subscription_items: {
            include: { price: { include: { chargebee: true } } },
            where: { removed_at: null },
          },
          studio: true,
        },
      });

    const oldPlan = userSubscription.price_ids;

    const priceIds = subscriptionData.price_ids;

    const chargebeeInfo = await this.chargebeeService.findAll();

    const selectedPlan = chargebeeInfo.find(
      (item) =>
        item.price_id === priceIds.find((price) => !price.includes('Roaming')),
    );

    const isRoaming =
      selectedPlan.entitlements.includes('roaming') ||
      priceIds.find((price) => price.includes('Roaming'));

    let allAccessType = null;

    if (isRoaming) {
      if (selectedPlan.entitlements.includes('roaming')) {
        allAccessType = 'included';

        // Remove roaming from priceIds to prevent unnecessary charges
        const priceIndex = priceIds.findIndex((price) =>
          price.includes('Roaming'),
        );
        if (priceIndex > -1) priceIds.splice(priceIndex, 1);
      } else {
        allAccessType = 'purchased';
      }
    }

    const prices = await this.chargebeeService.getPricesFromPlanSet(
      userSubscription.studio.plan_set_id,
      priceIds,
    );

    const subscriptionItems = prices.map((studioPrice) =>
      this.chargebeeService.getItemPriceIdFromPlanSet(studioPrice),
    );

    // No invoice, since no pro-rata charges yet
    const { subscription } = await this.chargebeeService.upgradeSubscription(
      subscriptionData.chargebee_id,
      subscriptionItems,
    );

    if (subscription && !subscription.has_scheduled_changes) {
      const newPriceIds = [];
      const subscriptionItems = subscription.subscription_items;
      subscriptionItems.forEach((element: any) => {
        newPriceIds.push(element.item_price_id);
      });

      const newPlanPrice = await this.prismaService.planSetPrice.findFirst({
        where: {
          plan_set_id: userSubscription.studio.plan_set_id,
          price: {
            price_id: newPriceIds.find(
              (priceId) => !priceId.includes('Roaming'),
            ),
          },
        },
      });

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
          item: subscriptionData.item,
          all_access: allAccessType,
          subscription_items: {
            create: {
              price_id: newPlanPrice.price_id,
              type: PriceType.PLAN,
            },
            update: {
              where: {
                id: userSubscription.subscription_items.find(
                  (item: SubscriptionItem) => item.type === PriceType.PLAN,
                )?.id,
              },
              data: { removed_at: new Date() },
            },
          },
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
          subscription_items: {
            include: { price: { include: { chargebee: true } } },
            where: { removed_at: null },
          },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
          coupon_details: true,
        },
      });

      const billDetails = getNextBillingAmount(userSubscription);
      userSubscription = { ...userSubscription, bill_details: billDetails };

      // Remove roaming from subscriptionItems if included
      if (userSubscription.all_access === 'included') {
        const roamingItem = userSubscription.subscription_items.find(
          (item: SubscriptionItem) => item.type === PriceType.ADDON,
        );

        await this.prismaService.subscriptionItem.update({
          where: { id: roamingItem.id },
          data: { removed_at: new Date() },
        });
      }

      try {
        await this.analyticsService.track(
          'UPGRADE_PLAN',
          { userId },
          {
            old_plan: oldPlan.find((item) => !item.includes('Roaming')),
            new_plan: newPriceIds.find((item) => !item.includes('Roaming')),
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            plan_cadence: userSubscription.billing_period,
            all_access: !!userSubscription.all_access,
            renewal_date: userSubscription.next_billing_date,
            membership_start_date: userSubscription.start_date,
            country: userSubscription.user.country.name,
          },
        );

        // Update user-level membership plan in Segment identify
        await this.analyticsService.identify(userId, {
          plan: userSubscription.chargebee.name,
          membership_status: SubscriptionStatus.ACTIVE,
          // Handle all-access downgrade
          all_access: !!userSubscription.all_access,
          home_studio: userSubscription.studio.name,
          home_studio_timezone: userSubscription.studio?.timezone,
          plan_cadence: userSubscription.billing_period,
          renewal_date: userSubscription.next_billing_date,
          renewal_amount: billDetails.nextBill,
        });
      } catch (error) {
        Sentry.captureException(error);
      }

      await this.prismaService.user.update({
        where: { id: userId },
        data: {
          regular_credits: selectedPlan.total_class,
        },
      });
    } else {
      userSubscription =
        await this.subscriptionRepository.getSubscriptionByUserId(userId, {
          include: {
            studio: true,
            user: { include: { country: true } },
            chargebee: { include: { item_details: true } },
            subscription_items: {
              include: { price: { include: { chargebee: true } } },
              where: { removed_at: null },
            },
            scheduled_changes: {
              include: {
                chargebee_item: true,
                chargebee_price: true,
              },
            },
            coupon_details: true,
          },
        });
    }

    return userSubscription;
  }

  async downgradePlan(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          scheduled_changes: true,
          subscription_items: {
            where: { removed_at: null },
          },
          studio: true,
          user: {
            include: { country: true }
          }
        },
      });

    const chargebeeInfo = await this.chargebeeService.findAll();

    const scheduledRemoveRoaming = !!userSubscription.scheduled_changes.find(
      (change) => change.old_item === 'Roaming',
    );

    const oldPrice = userSubscription.subscription_items.find(
      (item: SubscriptionItem) => item.type === PriceType.PLAN,
    );
    const oldPriceId = userSubscription.price_ids.find(
      (item) => !item.includes('Roaming'),
    );
    const oldItem = chargebeeInfo.find((item) => item.price_id === oldPriceId);

    const prices = await this.chargebeeService.getPricesFromPlanSet(
      userSubscription.studio.plan_set_id,
      subscriptionData.price_ids,
    );

    let subscriptionItems = prices.map((studioPrice) =>
      this.chargebeeService.getItemPriceIdFromPlanSet(studioPrice),
    );

    if (scheduledRemoveRoaming) {
      subscriptionItems = subscriptionItems.filter(
        (item) => !item.item_price_id.includes('Roaming'),
      );
    }

    const chargebeeResult = await this.chargebeeService.downgradeSubscription(
      subscriptionData.chargebee_id,
      subscriptionItems,
    );

    if (chargebeeResult && chargebeeResult.has_scheduled_changes) {
      const switchPlan = prices.find(
        (price) =>
          price.price.item === subscriptionData.switch_item &&
          price.price.period_unit === userSubscription.billing_period,
      );

      const newPrice = await this.prismaService.planSetPrice.findFirst({
        where: {
          plan_set_id: userSubscription.studio.plan_set_id,
          price: { price_id: switchPlan.price.price_id },
        },
        include: { price: true },
      });

      // If a downgrade on this plan already exists, update it
      const existingChange = userSubscription.scheduled_changes.find(
        (change) => change.old_item === oldItem.item_id,
      );

      if (existingChange) {
        await this.prismaService.scheduledSubscriptionChange.update({
          where: { id: existingChange.id },
          data: {
            new_item: subscriptionData.switch_item,
            new_price_id: newPrice.price_id,
            effective_date: new Date(chargebeeResult.next_billing_at * 1000),
          },
        });
      } else {
        // Otherwise, create a new subscription change record
        await this.prismaService.scheduledSubscriptionChange.create({
          data: {
            old_item: oldItem.item_id,
            old_price_id: oldPrice.price_id,
            new_item: subscriptionData.switch_item,
            new_price_id: newPrice.price_id,
            effective_date: new Date(chargebeeResult.next_billing_at * 1000),
            subscription_id: userSubscription.id,
          },
        });
      }

      userSubscription = await this.findByUserId(userId);

      try {
        await this.analyticsService.track(
          subscriptionData.is_admin_action
            ? SegmentEventNames.ADMIN_PLAN_CHANGE_SCHEDULED
            : SegmentEventNames.PLAN_CHANGE_SCHEDULED,
          { userId },
          {
            old_plan: oldPriceId,
            new_plan: switchPlan.price.price_id,
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            new_plan_price: newPrice?.price?.price ? newPrice?.price?.price : 0,
            plan_cadence: userSubscription.billing_period,
            all_access: !!userSubscription.all_access,
            scheduled_downgrade_date: userSubscription.end_date,
            membership_start_date: userSubscription.start_date,
            country: userSubscription.user.country.name,
            type: 'Downgrade',
          },
        );
      } catch (error) {
        Sentry.captureException(error);
      }

      // Send email about scheduled plan downgrade
      try {
        const renewalDate = userSubscription.next_billing_date;
        const zonedPlanStartDate = toZonedTime(
          renewalDate,
          userSubscription.studio.timezone,
        );

        const switchPlanPeriod =
          switchPlan.price.period_unit === 'month' ? 'Monthly' : 'Annual';

        await this.socketLabsService.sendScheduledPlanChangeEmail(
          userSubscription.user,
          {
            new_plan_start_date: format(zonedPlanStartDate, 'dd LLL yyyy'),
            new_plan: planLabelMapper[switchPlan.price.chargebee.name],
            plan_period: switchPlanPeriod,
            cta_link: `${this.configService.get('CLIENT_URL')}/manage-membership`,
          },
        );
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Scheduled plan change email - SocketLabs error')
          .captureException(error);
      }
    } else {
      userSubscription = await this.findByUserId(userId);
    }

    try {
      const subscriptionChargebeeId = userSubscription.chargebee_id;
      const isBillingAddressRequired = userSubscription?.user?.country?.require_billing_address ?? false;
      await this.getNextBillingDetails(subscriptionChargebeeId, isBillingAddressRequired);
    } catch (error) {
      Sentry.getCurrentScope()
          .setTransactionName('Subscription downgrade - Next billing details error')
          .captureException(error);
    }

    return userSubscription;
  }

  // Activate new plan when subscription is cancelled
  async activatePlan(
    userId: string,
    subscriptionData: ReactivateWithCouponDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          studio: { include: { capacity_settings: true } },
          chargebee: true,
          subscription_items: {
            where: { removed_at: null },
          },
          user: {
            include: { country: { include: { door_access_provider: true } } },
          },
        },
      });

    const timezone = userSubscription.studio.timezone;

    const currentDateStudioTimeZone = toZonedTime(new Date(), timezone);
    const subStartDate = fromZonedTime(
      startOfDay(currentDateStudioTimeZone),
      timezone,
    );

    const oldPlan = userSubscription.price_ids;

    const priceIds = subscriptionData.price_ids;

    const chargebeeInfo: ChargebeePlanPrice[] =
      await this.chargebeeService.findAll();

    const selectedPlan = chargebeeInfo.find(
      (item) =>
        item.price_id === priceIds.find((price) => !price.includes('Roaming')),
    );

    const isRoaming =
      selectedPlan.entitlements.includes('roaming') ||
      priceIds.find((price) => price.includes('Roaming'));

    let allAccessType = null;

    if (isRoaming) {
      if (selectedPlan.entitlements.includes('roaming')) {
        allAccessType = 'included';

        // Remove roaming from priceIds to prevent unnecessary charges
        const priceIndex = priceIds.findIndex((price) =>
          price.includes('Roaming'),
        );
        if (priceIndex > -1) priceIds.splice(priceIndex, 1);
      } else {
        allAccessType = 'purchased';
      }
    }

    try {
      const prices = await this.chargebeeService.getPricesFromPlanSet(
        userSubscription.studio.plan_set_id,
        priceIds,
      );

      const newChargebeePriceIds = prices.map((studioPrice) =>
        this.chargebeeService.getItemPriceIdFromPlanSet(studioPrice),
      );

      const coupon = subscriptionData.coupon;
      const couponIds: string[] = coupon ? [coupon] : [];

      const { subscription, invoice } =
        await this.chargebeeService.activateSubscription(
          subscriptionData.chargebee_id,
          newChargebeePriceIds,
          subStartDate,
          couponIds,
        );

      const newPriceIds = [];
      const subscriptionItems = subscription.subscription_items;
      subscriptionItems.forEach((element: any) => {
        newPriceIds.push(element.item_price_id);
      });

      const timezone = userSubscription.studio.timezone;

      const creditStartStudioTimezone = toZonedTime(
        new Date(subscription.current_term_start * 1000),
        timezone,
      );

      let nextBillingDate = fromTimestampInSeconds(
        subscription.next_billing_at,
      );
      let endDate = fromTimestampInSeconds(subscription.current_term_end);

      const { next_billing_date, end_date } =
        await this.chargebeeService.adjustNextBillingDate(
          subscriptionData.chargebee_id,
          nextBillingDate,
          endDate,
          timezone,
        );

      nextBillingDate = next_billing_date;
      endDate = end_date;

      const creditStartDate = fromZonedTime(
        startOfDay(creditStartStudioTimezone),
        timezone,
      );

      const creditEndDate = fromZonedTime(
        endOfDay(subDays(addMonths(creditStartStudioTimezone, 1), 1)),
        timezone,
      );

      const newPlanPrice = await this.prismaService.planSetPrice.findFirst({
        where: {
          plan_set_id: userSubscription.studio.plan_set_id,
          price: {
            price_id: newPriceIds.find(
              (priceId) => !priceId.includes('Roaming'),
            ),
          },
        },
      });

      const subscriptionStartDate = new Date(
        subscription.current_term_start * 1000,
      );

      const couponStartDate = subscription.coupon
        ? subscriptionStartDate
        : null;

      const couponEndDate = subscription.coupon
        ? await this.subscriptionRepository.calculateCouponEndDate(
            coupon,
            subscriptionStartDate,
          )
        : null;

      // All line-items have the same tax rate, so we can use the first one
      // All reactivations lead to active, paid subscriptions - no need to get tax rate from estimates API
      let taxRate = invoice?.line_items?.[0]?.tax_rate ?? null;
      const subTotal = invoice?.sub_total ?? null;
      const total = invoice?.total ?? null;

      // Convert to Prisma.Decimal if not null - keep 0 as a valid value
      taxRate =
        taxRate !== null && taxRate !== undefined
          ? new Prisma.Decimal(taxRate)
          : null;

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
          item: subscriptionData.item,
          all_access: allAccessType,
          status: subscription.status,
          initial_status: subscription.status,
          trial_at_signup: subscription.status === SubscriptionStatus.IN_TRIAL,
          future_at_signup: subscription.status === SubscriptionStatus.FUTURE,
          start_date: subscriptionStartDate,
          end_date: endDate,
          credit_start_date: creditStartDate,
          credit_end_date: creditEndDate,
          billing_period: subscription.billing_period_unit,
          activated_date: new Date(subscription.activated_at * 1000),
          next_billing_date: nextBillingDate,
          coupon: subscription.coupon ?? null,
          coupon_applied_at: couponStartDate,
          coupon_expire_at: couponEndDate,
          tax_rate: taxRate,
          sub_total: subTotal,
          total: total,
          subscription_items: {
            create: {
              price_id: newPlanPrice.price_id,
              type: PriceType.PLAN,
            },
            updateMany: {
              where: {
                id: {
                  in: userSubscription.subscription_items.map(
                    (item: SubscriptionItem) => item.id,
                  ),
                },
              },
              data: { removed_at: new Date() },
            },
          },
        },
        include: {
          studio: true,
          user: {
            include: { country: { include: { door_access_provider: true } } },
          },
          chargebee: { include: { item_details: true } },
          subscription_items: {
            include: { price: { include: { chargebee: true } } },
            where: { removed_at: null },
          },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
          coupon_details: true,
        },
      });

      await this.prismaService.user.update({
        where: { id: userId },
        data: {
          regular_credits: selectedPlan.total_class,
        },
      });

      // Add annual plan cron handling if needed
      if (userSubscription.billing_period === 'year') {
        let executeAt: Date = userSubscription.credit_end_date;

        if (
          userSubscription.user.email.toLowerCase().includes('prontotest.com')
        ) {
          executeAt = addMinutes(new Date(), 10);
        }

        await this.schedulerService.createOrUpdateSchedule(
          executeAt,
          ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
          true,
          {
            subscription_id: userSubscription.id,
          },
        );
      }

      const billDetails = getNextBillingAmount(userSubscription);
      userSubscription = { ...userSubscription, bill_details: billDetails };

      if (invoice.line_items) {
        //Create invoice
        await this.invoiceService.createOrUpdate(invoice);
        for (const transaction of invoice.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoice,
            transaction,
          );
        }
      }

      // Re-instate Kisi access (only if Kisi is the door access provider)
      try {
        await withRegionalKisiGuard(userSubscription.user, async () => {
          await this.kisiService.updateUserAccess(
            userSubscription.user.kisi_id,
            true,
          );
        });
      } catch (error) {
        Sentry.captureException(error);
      }

      // Re-instate door access
      try {
        await this.doorAccessService.provisionUser(userSubscription.user);
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName(
            'Reactivate Subscription - Door Access error',
          );
          Sentry.captureException(error);
        });
      }

      try {
        await this.analyticsService.track(
          SegmentEventNames.REACTIVATE_CANCELLED_PLAN,
          { userId },
          {
            old_plan: oldPlan.find((item) => !item.includes('Roaming')),
            new_plan: newPriceIds.find((item) => !item.includes('Roaming')),
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            plan_cadence: userSubscription.billing_period,
            all_access: !!userSubscription.all_access,
            renewal_date: userSubscription.next_billing_date,
            membership_start_date: userSubscription.start_date,
            membership_status: userSubscription.status,
            country: userSubscription.user.country.name,
          },
        );

        // Update user-level membership plan in Segment identify
        await this.analyticsService.identify(userId, {
          plan: userSubscription.chargebee.name,
          membership_status: userSubscription.status,
          future_member_at_signup:
            userSubscription.status === SubscriptionStatus.FUTURE,
          trial_member_at_signup:
            userSubscription.status === SubscriptionStatus.IN_TRIAL,
          // Handle all-access downgrade
          all_access: !!userSubscription.all_access,
          home_studio: userSubscription.studio.name,
          original_studio: userSubscription.studio.name,
          home_studio_timezone: userSubscription.studio?.timezone,
          plan_cadence: userSubscription.billing_period,
          renewal_date: userSubscription.next_billing_date,
          renewal_amount: billDetails.nextBill,
        });
      } catch (error) {
        console.log(error);
        Sentry.captureException(error);
      }

      return userSubscription;
    } catch (error) {
      console.log(error);
      Sentry.getCurrentScope()
        .setTransactionName('Reactivate Subscription')
        .captureException(error);

      throw new HttpException(error.message, HttpStatus.BAD_REQUEST);
    }
  }

  @CatchWithSentry('Get Next Billing Details')
  async getNextBillingDetails(chargebeeSubId: string, isBillingAddressRequired: boolean = false) {
    const res: ChargebeeEstimate = await this.chargebeeService.getSubscriptionEstimate(chargebeeSubId);

    if (!res) {
      return {
        renewal_date: null,
        next_plan_name: null,
        line_item_cost: 0,
        discount_type: null,
        discounted_price: 0,
        discount_percent: 0,
        coupon_discount: 0,
        tax_rate: 0,
        sales_tax: 0,
        sub_total: 0,
        total: 0,
        is_roaming_enable: false,
        is_roaming_next: false,
      };
    }

    const sub = res.subscription_estimate;
    const inv = res.invoice_estimate;

    const renewal_date = sub?.next_billing_at
      ? new Date(sub.next_billing_at * 1000)
      : null;

    const toUnits = (cents: number): number => {
      const n = Number(cents);
      if (!Number.isFinite(n)) return 0;
      return Math.trunc(n) / 100;
    };

    const priceWithTax = (amount: number, taxRate: number): number => {
      return amount + (amount * (taxRate ?? 0)) / 100;
    };

    const total = toUnits(inv?.total);
    const sub_total = isBillingAddressRequired
      ? toUnits(inv?.sub_total)
      : total;

    const lineItemCostCents = inv?.line_items
      ? inv.line_items.reduce(
          (sum: number, li) => sum + priceWithTax(li.amount, li.tax_rate),
          0,
        )
      : 0;
    const line_item_cost = toUnits(lineItemCostCents);

    let discounted_price = 0;
    let discount_percent = 0;
    let discount_type: string | null = null;
    let coupon_discount = 0;

    let next_plan_name: string | null = null;
    let is_roaming_enable = false;
    let is_roaming_next = false;
    let tax_rate = 0;

    // Calculate sales tax
    let sales_tax = 0;
    if (Array.isArray(inv?.taxes) && inv.taxes.length > 0) {
      const totalTaxCents = inv.taxes.reduce((sum: number, t) => sum + (Number(t?.amount) || 0), 0);
      sales_tax = toUnits(totalTaxCents);
    }

    if (Array.isArray(inv?.discounts) && inv.discounts.length > 0) {
      const d = inv.discounts[0] || null;
      let discountAmount = Number(d?.amount) || 0;

      // For Tax-inclusive regions, add taxes to discount amount if present
      if (Array.isArray(inv?.taxes) && inv.taxes.length > 0) {
        if (!isBillingAddressRequired) {
          const totalTax = inv.taxes.reduce((sum: number, t) => sum + (Number(t?.amount) || 0), 0);
          discountAmount += totalTax;
        }
      }

      discounted_price = toUnits(discountAmount);
      coupon_discount = toUnits(Number(d?.amount) || 0);
      const pct = Number((d as any)?.discount_percentage);
      discount_percent = Number.isFinite(pct) ? pct : 0;
      discount_type = d?.discount_type || null;
    }

    if (Array.isArray(inv?.line_items) && inv.line_items.length > 0) {
      const planItem = inv.line_items.find(
        (li) => li?.entity_type === 'plan_item_price',
      );
      const roamingItem = inv.line_items.find(
        (li) =>
          li?.entity_type === 'addon_item_price' &&
          li?.entity_id?.includes('Roaming'),
      );

      if (planItem) {
        next_plan_name = planItem.description || null;
        tax_rate = planItem.tax_rate || 0;
      }

      if (roamingItem) {
        is_roaming_enable = true;
        is_roaming_next = true; //TODO: check this
      }
    }

    const nextBillingDetails = {
      renewal_date,
      next_plan_name,
      line_item_cost,
      discount_type,
      discounted_price,
      discount_percent,
      coupon_discount,
      tax_rate,
      sales_tax,
      sub_total,
      total,
      is_roaming_enable,
      is_roaming_next,
    };


    await this.prismaService.subscription.update({
      where: { chargebee_id: chargebeeSubId },
      data: {
        next_billing_details: nextBillingDetails,
      }
    });   

    return nextBillingDetails;
  }
}

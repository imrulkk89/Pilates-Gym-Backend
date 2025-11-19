import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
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
import {
  Subscription,
  SubscriptionItem,
  PriceType,
  ScheduledJobType,
  Prisma,
  DoorAccessProviderType,
} from '@prisma/client';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { InvoiceService } from 'src/invoice/invoice.service';
import { KisiService } from 'src/kisi/kisi.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SegmentEventNames } from 'src/segment/common/events';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';
import {
  SubscriptionItemDto,
  SubscriptionResponseDto,
} from './dto/response/subscription-response.dto';
import { ReactivateWithCouponDto } from './dto/reactivate-with-coupon.dto';
import { SubscriptionStatus } from './types/subscriptionStatus';
import { PlanSetPriceWithInfo } from './types/subscription';
import { getNextBillingAmount } from './helpers';
import { fromTimestampInSeconds } from 'src/helpers/date-converters';
import { scheduledChangePlanEmail } from 'src/common/constants/email';
import { planLabelMapper } from './constants';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from './repository/subscription.repository.interface';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { VerkadaService } from 'src/verkada/verkada.service';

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
    private readonly verkadaService: VerkadaService,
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
      }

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
          user: { include: { country: true, inviter: { select: { invite_flow_type: true } } } },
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
            },
          },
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
      },
    );

    const billDetails = getNextBillingAmount(result);
    result = { ...result, bill_details: billDetails };

    // normalize and coerce DB Decimal|null|undefined -> number|null
    const tr = result?.tax_rate;
    result.tax_rate = tr === null || tr === undefined ? null : Number(tr);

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
          user: { include: { country: true, inviter: { select: { invite_flow_type: true } }, } },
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
              invite_flow_type: updatedSubscription.user?.inviter?.invite_flow_type ?? null,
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
          user: { include: { country: {
            include: { door_access_provider: true },
          } } },
        },
      });

      const isRoaming = !!userSubscription?.all_access;
      
      // Re-add user to Verkada access group
      try {
        const doorAccessProvider = userSubscription?.user?.country?.door_access_provider;
        if(doorAccessProvider && doorAccessProvider?.name === DoorAccessProviderType.VERKADA) {
          await this.verkadaService.grantUserDoorAccess(userSubscription.user);
        }
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Reactivate - reactivateCanceledSubs - Verkada error')
          .captureException(error);
      }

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
        user: { include: { country: true } },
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
          await this.kisiService.updateRoles(updatedSubscription.user.kisi_id, {
            allAccess: false,
            group_id: parseInt(updatedSubscription.studio.kisi_group_id),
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
        await this.kisiService.updateRoles(userSubscription.user.kisi_id, {
          allAccess: true,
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
      const switchPlan = chargebeeInfo.find(
        (item) =>
          item.item_id === subscriptionData.switch_item &&
          item.period_unit === userSubscription.billing_period,
      );

      const newPrice = await this.prismaService.planSetPrice.findFirst({
        where: {
          plan_set_id: userSubscription.studio.plan_set_id,
          price: { price_id: switchPlan.price_id },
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
            new_plan: switchPlan.price_id,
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
          switchPlan.period_unit === 'month' ? 'Monthly' : 'Annual';

        const options = {
          ...scheduledChangePlanEmail,
          mergeData: {
            member_first_name: userSubscription.user.first_name,
            new_plan_start_date: format(zonedPlanStartDate, 'dd LLL yyyy'),
            new_plan: planLabelMapper[switchPlan.name],
            plan_period: switchPlanPeriod,
            cta_link: `${this.configService.get('CLIENT_URL')}/manage-membership`,
          },
        };

        await this.socketLabsService.sendEmail(userSubscription.email, options);
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Scheduled plan change email - SocketLabs error')
          .captureException(error);
      }
    } else {
      userSubscription = await this.findByUserId(userId);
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
          user: { include: { country: { include: { door_access_provider: true } } } },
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
          user: { include: { country: { include: { door_access_provider: true } } } },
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

      // Re-instate Kisi access
      try {
        await this.kisiService.updateUserAccess(
          userSubscription.user.kisi_id,
          true,
        );
      } catch (error) {
        Sentry.captureException(error);
      }

      try {
        if (userSubscription.user.country?.door_access_provider?.name === DoorAccessProviderType.VERKADA) {
          await this.verkadaService.grantUserDoorAccess(userSubscription.user);
        }
      } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Activate Plan - Verkada error')
            .captureException(error);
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
}

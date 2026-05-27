import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Country,
  PriceType,
  Prisma,
  ScheduledJobType,
  Subscription,
  SubscriptionItem,
} from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import {
  Estimate as ChargebeeEstimate,
  Subscription as ChargebeeSubscription,
} from 'chargebee-typescript/lib/resources';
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
import { BookingService } from 'src/booking/booking.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { DoorAccessService } from 'src/door-access/door-access.service';
import {
  convertDateToNewTimezone,
  fromTimestampInSeconds,
  needsTimezoneAdjustment,
  toTimestampInSeconds,
} from 'src/helpers/date-converters';
import { HelperService } from 'src/helpers/helper.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { withRegionalKisiGuard } from 'src/kisi/helpers/kisi-guard.helper';
import { KisiService } from 'src/kisi/kisi.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SegmentEventNames } from 'src/segment/common/events';
import { sanitizeTrackingIdsOrNull } from 'src/segment/common/tracking-ids';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { planLabelMapper } from './constants';
import { ReactivateWithCouponDto } from './dto/reactivate-with-coupon.dto';
import { NextBillingEstimateDto } from './dto/response/next-billing-estimate.dto';
import {
  BillDetailsDto,
  SubscriptionItemDto,
  SubscriptionResponseDto,
} from './dto/response/subscription-response.dto';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';
import {
  chargebeeEstimateAmount,
  getActivatedDate,
  getNextBillingAmount,
} from './helpers';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from './repository/subscription.repository.interface';
import { EnrichedCancelSubscriptionBody } from './types/cancelReasons';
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
    private readonly bookingService: BookingService,
    private readonly helperService: HelperService,
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {}

  async create(
    chargebeeId: string,
    chargebeeSubscription: ChargebeeSubscription,
    billingPeriod: string,
    startDate: Date,
    endDate: Date,
    nextBillingDate: Date,
    allAccessType: string | null,
    creditStartDate: Date,
    creditEndDate: Date,
    userData: Partial<CreateUserDto>,
    country: Country,
  ): Promise<Subscription> {
    try {
      let couponInfo = null;

      if (userData?.coupon) {
        couponInfo = await this.prismaService.coupon.findUnique({
          where: { chargebee_id: userData.coupon },
        });
      }

      const shouldSaveCoupon =
        couponInfo && couponInfo.duration_type !== 'one_time';

      const couponEndDate: Date | null =
        await this.subscriptionRepository.calculateCouponEndDate(
          userData?.coupon,
          startDate,
        );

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
          coupon: shouldSaveCoupon ? couponInfo?.chargebee_id : null,
          coupon_applied_at: shouldSaveCoupon ? startDate : null,
          coupon_expire_at: couponEndDate, // Will be null if one time coupon
          status: chargebeeSubscription.status ?? SubscriptionStatus.ACTIVE,
          initial_status:
            chargebeeSubscription.status ?? SubscriptionStatus.ACTIVE,
          activated_date: getActivatedDate(chargebeeSubscription, startDate),
          trial_at_signup: !!userData.inviter_id,
          future_at_signup:
            chargebeeSubscription.status === SubscriptionStatus.FUTURE,
          client_user_agent: userData.client_user_agent ?? null,
          click_ids: sanitizeTrackingIdsOrNull(userData.click_ids),
          browser_ids: sanitizeTrackingIdsOrNull(userData.browser_ids),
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

      const showSalesTax = country?.show_sales_tax ?? false;

      const nextBillingDetails = await this.createNextBillingEstimate(
        subscription.chargebee_id,
        showSalesTax,
      );

      await this.prismaService.subscription.update({
        where: { id: subscription.id },
        data: {
          tax_rate: nextBillingDetails.tax_rate,
          sub_total: nextBillingDetails.sub_total,
          total: nextBillingDetails.total,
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
          region_code: subscription.user.country.country_code,
          region: subscription.user.country.name,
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
            region_code: subscription.user.country.country_code,
            region: subscription.user.country.name,
          };

          await this.analyticsService.track(
            SegmentEventNames.START_FREE_TRIAL,
            { userId: userData.id },
            freeTrialEventProperties,
          );
        }

        if (userData?.coupon?.length) {
          // Add coupon event properties
          if (couponInfo?.period) {
            const duration = couponInfo.period;
            properties.coupon_duration_in_months =
              couponInfo.period_unit === 'month' ? duration : duration * 12;
          }

          await this.analyticsService.track(
            SegmentEventNames.COUPON_APPLIED_ON_SIGNUP,
            { userId: userData.id },
            {
              ...properties,
              coupon_ID: couponInfo?.chargebee_id,
              percentage_discount: couponInfo?.discount_value,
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
          user: {
            include: {
              country: {
                include: { door_access_provider: true },
              },
            },
          },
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

    let nextBill: Partial<NextBillingEstimateDto> | null =
      result?.next_billing_details;

    if (!nextBill) {
      const showSalesTax = result?.user?.country?.show_sales_tax ?? false;
      nextBill = await this.createNextBillingEstimate(
        result.chargebee_id,
        showSalesTax,
        result?.all_access || result?.coupon
          ? { subscription: result }
          : undefined,
      );
    }

    // Map createNextBillingEstimate output to BillDetailsDto format
    const billDetails: BillDetailsDto = {
      amount: nextBill.line_item_cost ?? 0,
      period: result.billing_period ?? 'month',
      isRoaming: nextBill.is_roaming_enable ?? false,
      isNextRoaming: nextBill.is_roaming_next ?? false,
      roamingPrice: nextBill.roaming_price ?? 0,
      nextBill: nextBill.total ?? 0,
      salesTax: nextBill.sales_tax?.toString(),
      discountPrice: nextBill.after_discount?.toString(),
      totalDiscount: nextBill.coupon_discount?.toString(),
      couponEndDate: nextBill.coupon_end_date ?? null,
      downgradePlan: nextBill.downgrade_plan,
      downgradePlanBill: nextBill.downgrade_plan_bill,
      downgradePlanPeriod: nextBill.downgrade_plan_period,
    };

    result = { ...result, bill_details: billDetails };

    // normalize and coerce DB Decimal|null|undefined -> number|null
    result.tax_rate = result?.tax_rate == null ? null : Number(result.tax_rate);
    result.sub_total =
      result?.sub_total == null ? null : Number(result.sub_total);
    result.total = result?.total == null ? null : Number(result.total);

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
    cancelSubscriptionDto: EnrichedCancelSubscriptionBody,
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
        await this.prismaService.cancellationReasons.create({
          data: {
            subscription_id: updatedSubscription.id,
            studio_id: updatedSubscription.studio_id,
            cancel_category_id: cancelSubscriptionDto.category_id,
            cancel_option_id: cancelSubscriptionDto.option_id,
            notes: cancelSubscriptionDto.notes,
          },
        });
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Cancel Subscription: Cancellation Reason');
          scope.setExtras({ subscription_id: updatedSubscription.id });
          Sentry.captureException(error);
        });
      }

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
            cancellation_reason: cancelSubscriptionDto.category_name,
            cancellation_sub_reason: cancelSubscriptionDto.option_name,
            cancellation_free_text: cancelSubscriptionDto.notes,
            future_member: isFutureSub,
            is_free_trial:
              currentSubscription.status === SubscriptionStatus.IN_TRIAL,
            region_code: updatedSubscription.user.country.country_code,
            region: updatedSubscription.user.country.name,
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
              region_code: updatedSubscription.user.country?.country_code,
              region: updatedSubscription.user.country?.name,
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
        const cancellationReason =
          await this.prismaService.cancellationReasons.findFirst({
            where: { subscription_id: userSubscription.id },
            orderBy: { created_at: 'desc' },
          });

        if (cancellationReason) {
          await this.prismaService.cancellationReasons.update({
            where: { id: cancellationReason.id },
            data: { deleted_at: new Date() },
          });
        }
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName(
            'Reactivate Cancelled Subscription: Cancellation Reason',
          );
          scope.setExtras({ subscription_id: userSubscription.id });
          Sentry.captureException(error);
        });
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
            region_code: userSubscription.user.country.country_code,
            region: userSubscription.user.country.name,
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

  @CatchWithSentry('Update Studio - Error', { rethrowError: true })
  async updateStudio(
    userId: string,
    studioId: string,
  ): Promise<SubscriptionResponseDto> {
    // Get new studio details
    const newStudio = await this.prismaService.homeStudio.findUnique({
      where: { id: studioId },
    });

    if (!newStudio) {
      throw new HttpException('Studio not found', HttpStatus.NOT_FOUND);
    }

    if (newStudio.archived_at) {
      throw new HttpException(
        'Studio is no longer available',
        HttpStatus.BAD_REQUEST,
      );
    }

    // Find original subscription to get original studio details
    const originalsubscription =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: { studio: true },
      });

    // Update subscription dates in chargebee for new studio timezone
    const oldTimezone = originalsubscription.studio.timezone;
    const newTimezone = newStudio.timezone;

    const needsBillingDateAdjustment = needsTimezoneAdjustment(
      oldTimezone,
      newTimezone,
      originalsubscription.next_billing_date,
    );

    const needsCreditEndDateAdjustment = needsTimezoneAdjustment(
      oldTimezone,
      newTimezone,
      originalsubscription.credit_end_date,
    );

    const needsAdjustment =
      needsBillingDateAdjustment || needsCreditEndDateAdjustment;

    let convertedNextBillingDate: Date | null = null;
    let convertedEndDate: Date | null = null;
    let convertedCreditEndDate: Date | null = null;

    if (needsAdjustment) {
      try {
        // Check if subscription status allows date changes (Chargebee doesn't allow changing NBD of future subs)
        const isFutureSub =
          originalsubscription.status === SubscriptionStatus.FUTURE;

        if (!isFutureSub && needsBillingDateAdjustment) {
          // Convert next_billing_date and end_date to new timezone
          convertedNextBillingDate = convertDateToNewTimezone(
            originalsubscription.next_billing_date,
            oldTimezone,
            newTimezone,
          );

          convertedEndDate = convertDateToNewTimezone(
            originalsubscription.end_date,
            oldTimezone,
            newTimezone,
          );

          // Update Chargebee with converted next billing date
          await this.chargebeeService.updateNextBillingDate(
            originalsubscription.chargebee_id,
            toTimestampInSeconds(convertedNextBillingDate),
          );
        }

        // Convert credit_end_date to new timezone
        if (needsCreditEndDateAdjustment) {
          convertedCreditEndDate = convertDateToNewTimezone(
            originalsubscription.credit_end_date,
            oldTimezone,
            newTimezone,
          );
        }
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName(
            'Update Studio - Chargebee Date Update Error',
          );
          Sentry.captureException(error);
        });
        // Re-throw to prevent DB update if Chargebee fails
        throw error;
      }
    }

    // Prepare update data
    const updateData: any = { studio_id: newStudio.id };

    if (needsAdjustment) {
      if (convertedNextBillingDate) {
        updateData.next_billing_date = convertedNextBillingDate;
      }
      if (convertedEndDate) {
        updateData.end_date = convertedEndDate;
      }
      if (convertedCreditEndDate) {
        updateData.credit_end_date = convertedCreditEndDate;
      }
    }

    const updatedSubscription = await this.prismaService.subscription.update({
      where: { user_id: userId },
      data: updateData,
      include: {
        user: { include: { country: true } },
        studio: true,
      },
    });

    // Update annual plan cron job if subscription is annual and credit_end_date was adjusted
    if (
      needsAdjustment &&
      updatedSubscription.billing_period === 'year' &&
      convertedCreditEndDate
    ) {
      await this.helperService.updateAnnualSubscriptionCronJob(
        updatedSubscription.id,
        convertedCreditEndDate,
      );
    }

    // Update Chargebee custom field
    await this.chargebeeService.updateHomeStudioField(
      updatedSubscription.studio.name,
      {
        customerId: updatedSubscription.user.chargebee_id,
        subscriptionId: updatedSubscription.chargebee_id,
      },
    );

    // Update user-level home studio in Segment identify
    await this.analyticsService.identify(userId, {
      home_studio: updatedSubscription.studio.name,
      home_studio_timezone: updatedSubscription.studio.timezone,
    });

    if (!updatedSubscription.all_access) {
      // Cancel bookings in old studio for non-all-access members
      await this.bookingService.removeBookingsAfterDate(
        updatedSubscription.user.id,
        await this.helperService.getCurrentDate(),
        {
          timezone: originalsubscription.studio.timezone,
          setStartDateToMidnight: false,
        },
      );

      // Update Kisi Group access on studio change (for non-all-access members)
      try {
        await withRegionalKisiGuard(
          updatedSubscription.user,
          async (countryCode: string) => {
            await this.kisiService.updateRoles(
              updatedSubscription.user.kisi_id,
              countryCode,
              {
                allAccess: false,
                group_id: parseInt(updatedSubscription.studio.kisi_group_id),
              },
            );
          },
        );
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Update Studio - Kisi error');
          Sentry.captureException(error);
        });
      }
    }

    // Track event
    try {
      await this.analyticsService.track(
        'CHANGE_HOME_STUDIO',
        { userId },
        {
          studio_id: updatedSubscription.studio.id,
          studio: updatedSubscription.studio.name,
        },
      );
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Update Studio - Segment error');
        Sentry.captureException(error);
      });
    }

    return this.findByUserId(userId);
  }

  // Only used for changing studio - perhaps a better name is needed
  async update(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    // Clone and remove is_admin_action field from DTO
    const updateData = { ...subscriptionData };
    delete updateData.is_admin_action;

    const updatedSubscription = await this.prismaService.subscription.update({
      where: { user_id: userId },
      data: updateData,
      include: {
        studio: true,
        user: {
          include: {
            country: {
              include: { door_access_provider: true },
            },
          },
        },
        chargebee: { include: { item_details: true } },
      },
    });

    const properties: any = {
      studio_id: updatedSubscription.studio_id,
      studio: updatedSubscription.studio.name,
      plan: updatedSubscription.chargebee.name,
      plan_cadence: updatedSubscription.billing_period,
      all_access: !!updatedSubscription.all_access,
      renewal_date: updatedSubscription.next_billing_date,
      membership_start_date: updatedSubscription.start_date,
      country: updatedSubscription.user.country.name,
      region_code: updatedSubscription.user.country.country_code,
      region: updatedSubscription.user.country.name,
    };

    try {
      await this.analyticsService.track('CHANGE_SUB', { userId }, properties);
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
        await withRegionalKisiGuard(
          userSubscription.user,
          async (countryCode: string) => {
            await this.kisiService.updateRoles(
              userSubscription.user.kisi_id,
              countryCode,
              {
                allAccess: true,
              },
            );
          },
        );
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Add Roaming - Kisi error')
          .captureException(error);
      }

      //Estimate Next billing and save
      try {
        const showSalesTax =
          userSubscription.user.country?.show_sales_tax ?? false;
        await this.createNextBillingEstimate(
          userSubscription.chargebee_id,
          showSalesTax,
          { subscription: userSubscription },
        );
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Add Roaming - Next billing details error');
          Sentry.captureException(error);
        });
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
            region_code: userSubscription.user.country.country_code,
            region: userSubscription.user.country.name,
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

    try {
      await this.prismaService.subscription.update({
        where: { chargebee_id: subscriptionData.chargebee_id },
        data: {
          next_billing_details: null,
        },
      });
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Remove roaming - Next billing details error');
        Sentry.captureException(error);
      });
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
          region_code: userSubscription.user.country.country_code,
          region: userSubscription.user.country.name,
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
            region_code: userSubscription.user.country.country_code,
            region: userSubscription.user.country.name,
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
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
          subscription_items: {
            include: {
              price: {
                include: { chargebee: true },
              },
            },
            where: { removed_at: null },
          },
          studio: {
            include: {
              booking_settings: true,
              capacity_settings: true,
            },
          },
          user: {
            include: { country: true },
          },
          chargebee: { include: { item_details: true } },
          coupon_details: true,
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
            region_code: userSubscription.user.country.country_code,
            region: userSubscription.user.country.name,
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
      const showSalesTax =
        userSubscription?.user?.country?.show_sales_tax ?? false;
      await this.createNextBillingEstimate(
        subscriptionChargebeeId,
        showSalesTax,
        { subscription: userSubscription },
      );
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName(
          'Subscription downgrade - Next billing details error',
        );
        Sentry.captureException(error);
      });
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

      const coupon = subscriptionData.coupon ?? null;
      const couponIds: string[] = coupon ? [coupon] : [];

      const { subscription, invoice } =
        await this.chargebeeService.activateSubscription(
          subscriptionData.chargebee_id,
          newChargebeePriceIds,
          subStartDate,
          couponIds,
        );

      let couponInfo = null;

      if (coupon) {
        couponInfo = await this.prismaService.coupon.findUnique({
          where: { chargebee_id: coupon },
        });
      }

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

      const couponStartDate = coupon ? subscriptionStartDate : null;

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

      const updateData: Prisma.SubscriptionUncheckedUpdateInput = {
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
      };

      if (coupon && couponInfo?.duration_type === 'one_time') {
        // One-time coupons should not be persisted; clear any existing coupon details
        updateData.coupon_applied_at = null;
        updateData.coupon_expire_at = null;
        updateData.coupon = null;
      } else if (coupon) {
        // Persist non-one-time coupons
        updateData.coupon_applied_at = couponStartDate;
        updateData.coupon_expire_at = couponEndDate;
        updateData.coupon = coupon;
      }

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: updateData,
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
            region_code: userSubscription.user.country.country_code,
            region: userSubscription.user.country.name,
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

  @CatchWithSentry('Create Next Billing Details')
  async createNextBillingEstimate(
    chargebeeSubId: string,
    showSalesTax: boolean = false,
    options?: { subscription?: SubscriptionResponseDto },
  ): Promise<Partial<NextBillingEstimateDto>> {
    // getSubscriptionEstimate is likely to already use plan set price,
    // as Chargebee will use any current price override in the estimate.
    const res: ChargebeeEstimate =
      await this.chargebeeService.getSubscriptionEstimate(chargebeeSubId);
    let nextBillingDetails: Partial<NextBillingEstimateDto> =
      chargebeeEstimateAmount(res, showSalesTax);

    if (options?.subscription) {
      const {
        isNextRoaming,
        downgradePlan,
        downgradePlanBill,
        downgradePlanPeriod,
        couponEndDate,
      } = getNextBillingAmount(options.subscription);

      nextBillingDetails = {
        ...nextBillingDetails,
        is_roaming_next: isNextRoaming,
        downgrade_plan: downgradePlan,
        downgrade_plan_bill: downgradePlanBill,
        downgrade_plan_period: downgradePlanPeriod,
        coupon_end_date: couponEndDate,
      };
    }

    await this.prismaService.subscription.update({
      where: { chargebee_id: chargebeeSubId },
      data: {
        next_billing_details:
          nextBillingDetails as unknown as Prisma.InputJsonObject,
      },
    });

    return nextBillingDetails;
  }
}

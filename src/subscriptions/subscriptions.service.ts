import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { KisiService } from 'src/kisi/kisi.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import {
  addMonths,
  endOfDay,
  getUnixTime,
  startOfDay,
  subDays,
} from 'date-fns';
import { SubscriptionStatus } from './types/subscriptionStatus';
import { plainToInstance } from 'class-transformer';
import { SubscriptionResponseDto } from './dto/response/subscription-response.dto';
import { getNextBillingAmount } from './helpers';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { getCouponEndDate } from 'src/subscriptions/helpers';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from './repository/subscription.repository.interface';
import { SegmentEventNames } from 'src/segment/common/events';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly analyticsService: AnalyticsService,
    private readonly kisiService: KisiService,
    private readonly invoiceService: InvoiceService,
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
  ): Promise<Subscription> {
    try {
      const couponEndDate: Date | null = await this.calculateCouponEndDate(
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
          coupon:
            userData?.coupon && userData.coupon.length ? userData.coupon : null,
          coupon_applied_at: userData?.coupon ? startDate : null,
          coupon_expire_at: couponEndDate,
          status: chargebeeSubscription.status ?? SubscriptionStatus.ACTIVE,
        },
        include: {
          studio: { include: { capacity_settings: true } },
          user: { include: { country: true } },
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
        };

        await this.analyticsService.track(
          'CREATE_SUB',
          { userId: userData.id },
          properties,
        );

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
            'COUPON_APPLIED_ON_SIGNUP',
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
          user: true,
          chargebee: { include: { item_details: true } },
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

      return await this.calculateCouponEndDate(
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
        data: { status: updatedStatus },
        include: {
          studio: {
            include: {
              booking_settings: true,
              capacity_settings: true,
            },
          },
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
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
          },
        );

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

  async pauseSubscription(
    userId: string,
    resumeDate: string,
  ): Promise<Subscription> {
    let userSubscription =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
      });

    const subResumesAt: number = getUnixTime(resumeDate);

    const chargebeeResult = await this.chargebeeService.pauseSubscription(
      userSubscription.chargebee_id,
      subResumesAt,
    );

    if (chargebeeResult && chargebeeResult.status === 'paused') {
      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          pause_date: new Date(chargebeeResult.pause_date * 1000),
          resume_date: new Date(chargebeeResult.resume_date * 1000),
          activated_date: new Date(chargebeeResult.activated_at * 1000),
          next_billing_date: new Date(chargebeeResult.next_billing_at * 1000),
          status: SubscriptionStatus.PAUSED,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
      });

      const isRoaming = !!userSubscription?.all_access;

      try {
        await this.analyticsService.track(
          'PAUSE_SUB',
          { userId },
          {
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            plan_cadence: userSubscription.billing_period,
            all_access: isRoaming,
            pause_date: userSubscription.pause_date,
            resume_date: userSubscription.resume_date,
            membership_end_date: userSubscription.end_date,
            membership_start_date: userSubscription.start_date,
            country: userSubscription.user.country.name,
          },
        );

        // Update user-level membership status in Segment identify
        await this.analyticsService.identify(userId, {
          membership_status: SubscriptionStatus.PAUSED,
        });
      } catch (error) {
        Sentry.captureException(error);
      }
    }

    return userSubscription;
  }

  async reactivateCanceledSubs(
    userId: string,
    chargebeeId: string,
  ): Promise<Subscription> {
    let userSubscription;

    const chargebeeResult =
      await this.chargebeeService.reactivateCanceledSubs(chargebeeId);

    if (chargebeeResult && chargebeeResult.status === 'active') {
      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          activated_date: new Date(chargebeeResult.activated_at * 1000),
          next_billing_date: new Date(chargebeeResult.next_billing_at * 1000),
          status: SubscriptionStatus.ACTIVE,
        },
        include: {
          studio: true,
          chargebee: { include: { item_details: true } },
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
          },
        );

        // Update user-level membership status in Segment identify
        await this.analyticsService.identify(userId, {
          membership_status: SubscriptionStatus.ACTIVE,
        });
      } catch (error) {
        Sentry.captureException(error);
      }
    } else {
      userSubscription =
        await this.subscriptionRepository.getSubscriptionByUserId(userId);
    }

    return userSubscription;
  }

  async reactivatePausedSubs(
    userId: string,
    chargebeeId: string,
  ): Promise<Subscription> {
    let userSubscription;

    const chargebeeResult =
      await this.chargebeeService.reactivatePausedSubs(chargebeeId);

    if (chargebeeResult && chargebeeResult.status === 'active') {
      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          activated_date: new Date(chargebeeResult.activated_at * 1000),
          next_billing_date: new Date(chargebeeResult.next_billing_at * 1000),
          status: SubscriptionStatus.ACTIVE,
        },
        include: {
          studio: true,
          chargebee: { include: { item_details: true } },
          user: { include: { country: true } },
        },
      });

      const isRoaming = !!userSubscription?.all_access;

      try {
        await this.analyticsService.track(
          'UNDO_PAUSE_SUB',
          { userId },
          {
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            plan_cadence: userSubscription.billing_period,
            all_access: isRoaming,
            pause_date: userSubscription.pause_date,
            resume_date: userSubscription.resume_date,
            activated_date: userSubscription.activated_date,
            membership_end_date: userSubscription.end_date,
            membership_start_date: userSubscription.start_date,
            country: userSubscription.user.country.name,
          },
        );

        // Update user-level membership status in Segment identify
        await this.analyticsService.identify(userId, {
          membership_status: SubscriptionStatus.ACTIVE,
        });
      } catch (error) {
        Sentry.captureException(error);
      }
    } else {
      userSubscription =
        await this.subscriptionRepository.getSubscriptionByUserId(userId);
    }

    return userSubscription;
  }

  async update(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    // Find original subscription to compare
    const originalsubscription =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: { studio: true },
      });
    const updatedSubscription = await this.prismaService.subscription.update({
      where: { user_id: userId },
      data: subscriptionData,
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

    return updatedSubscription;
  }

  async updateItems(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId);

    const priceIds = subscriptionData.price_ids;
    const subscriptionItems = priceIds.map((priceId) => ({
      item_price_id: priceId,
    }));

    const { subscription, invoice } =
      await this.chargebeeService.updateSubscription(
        subscriptionData.chargebee_id,
        subscriptionItems,
      );

    if (subscription) {
      const newPriceIds = [];
      const subscriptionItems = subscription.subscription_items;
      subscriptionItems.forEach((element: any) => {
        newPriceIds.push(element.item_price_id);
      });

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
        },
      });

      const isRoaming = !!userSubscription?.all_access;

      // Track event
      try {
        await this.analyticsService.track(
          'CHANGE_SUB',
          { userId },
          {
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            plan_cadence: userSubscription.billing_period,
            all_access: isRoaming,
            renewal_date: userSubscription.next_billing_date,
            membership_start_date: userSubscription.start_date,
            country: userSubscription.user.country.name,
          },
        );
      } catch (error) {
        Sentry.captureException(error);
      }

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
    } else {
      userSubscription =
        await this.subscriptionRepository.getSubscriptionByUserId(userId, {
          include: {
            studio: true,
            user: { include: { country: true } },
            chargebee: { include: { item_details: true } },
          },
        });
    }

    // Update user-level home studio in Segment identify
    try {
      await this.analyticsService.identify(userId, {
        home_studio: userSubscription.studio.name,
        home_studio_timezone: userSubscription.studio?.timezone,
        membership_status: userSubscription.status,
        plan_cadence: userSubscription.billing_period,
        plan: userSubscription.chargebee.name,
        renewal_date: userSubscription.next_billing_date,
        all_access: !!userSubscription.all_access,
      });
    } catch (error) {
      Sentry.captureException(error);
    }

    return userSubscription;
  }

  async addRoaming(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId);

    // Throw if user already has roaming
    if (userSubscription.all_access) {
      throw new HttpException(
        'This Subscription already includes the All-Access add-on',
        HttpStatus.BAD_REQUEST,
      );
    }

    const subscriptionItems = subscriptionData.price_ids.map((priceId) => ({
      item_price_id: priceId,
    }));

    try {
      // Update chargebee
      const { subscription } = await this.chargebeeService.updateSubscription(
        subscriptionData.chargebee_id,
        subscriptionItems,
      );

      const newPriceIds = subscription.subscription_items.map(
        (element: any) => element.item_price_id,
      );

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
          all_access: 'purchased',
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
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
          renewal_amount: billDetails.nextBill,
        });
      } catch (error) {
        Sentry.captureException(error);
      }

      return plainToInstance(SubscriptionResponseDto, userSubscription, {
        excludeExtraneousValues: true,
      });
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
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
          coupon_details: true,
        },
      });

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

    const subscriptionItems = subscriptionData.price_ids.map((priceId) => ({
      item_price_id: priceId,
    }));

    const chargebeeInfo = await this.chargebeeService.findAll();

    const removedPriceId = userSubscription.price_ids.find(
      (item) => !subscriptionData.price_ids.includes(item),
    );

    const removedData = chargebeeInfo.find(
      (item) => item.price_id === removedPriceId,
    );

    try {
      // Update chargebee
      await this.chargebeeService.updateSubscription(
        subscriptionData.chargebee_id,
        subscriptionItems,
        { applyAtTermEnd: true },
      );

      // Create scheduled subscription change record in DB
      await this.prismaService.scheduledSubscriptionChange.create({
        data: {
          old_item: removedData.item_id,
          old_price_id: removedPriceId,
          effective_date: userSubscription.next_billing_date,
          subscription_id: userSubscription.id,
        },
      });
    } catch (error) {
      const newError: any = new Error('Failed to remove All-Access.');
      newError.original = error;

      throw newError;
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
        },
      );
    } catch (error) {
      Sentry.captureException(error);
    }

    userSubscription =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
          scheduled_changes: {
            include: {
              chargebee_item: true,
              chargebee_price: true,
            },
          },
          coupon_details: true,
        },
      });

    const billdetails = getNextBillingAmount(userSubscription);
    userSubscription = { ...userSubscription, bill_details: billdetails };

    return plainToInstance(SubscriptionResponseDto, userSubscription, {
      excludeExtraneousValues: true,
    });
  }

  async upgradePlan(
    userId: string,
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<Subscription> {
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId);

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

    const subscriptionItems = priceIds.map((priceId) => ({
      item_price_id: priceId,
    }));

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

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
          item: subscriptionData.item,
          all_access: allAccessType,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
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
        },
      });

    const chargebeeInfo = await this.chargebeeService.findAll();

    const oldPriceId = userSubscription.price_ids.find(
      (item) => !item.includes('Roaming'),
    );
    const oldItem = chargebeeInfo.find((item) => item.price_id === oldPriceId);

    const subscriptionItems = subscriptionData.price_ids.map((priceId) => ({
      item_price_id: priceId,
    }));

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

      // If a downgrade on this plan already exists, update it
      const existingChange = userSubscription.scheduled_changes.find(
        (change) => change.old_item === oldItem.item_id,
      );

      if (existingChange) {
        await this.prismaService.scheduledSubscriptionChange.update({
          where: { id: existingChange.id },
          data: {
            new_item: subscriptionData.switch_item,
            new_price_id: switchPlan.price_id,
            effective_date: new Date(chargebeeResult.next_billing_at * 1000),
          },
        });
      } else {
        // Otherwise, create a new subscription change record
        await this.prismaService.scheduledSubscriptionChange.create({
          data: {
            old_item: oldItem.item_id,
            old_price_id: oldItem.price_id,
            new_item: subscriptionData.switch_item,
            new_price_id: switchPlan.price_id,
            effective_date: new Date(chargebeeResult.next_billing_at * 1000),
            subscription_id: userSubscription.id,
          },
        });
      }

      userSubscription =
        await this.subscriptionRepository.getSubscriptionByUserId(userId, {
          include: {
            studio: true,
            chargebee: true,
            user: { include: { country: true } },
            scheduled_changes: {
              include: {
                chargebee_item: true,
                chargebee_price: true,
              },
            },
          },
        });

      try {
        await this.analyticsService.track(
          'DOWNGRADE_PLAN',
          { userId },
          {
            old_plan: oldPriceId,
            new_plan: switchPlan.price_id,
            studio_id: userSubscription.studio_id,
            studio: userSubscription.studio.name,
            plan: userSubscription.chargebee.name,
            plan_cadence: userSubscription.billing_period,
            all_access: !!userSubscription.all_access,
            scheduled_downgrade_date: userSubscription.end_date,
            membership_start_date: userSubscription.start_date,
            country: userSubscription.user.country.name,
          },
        );
      } catch (error) {
        Sentry.captureException(error);
      }
    } else {
      userSubscription =
        await this.subscriptionRepository.getSubscriptionByUserId(userId, {
          include: {
            studio: true,
            chargebee: true,
            user: { include: { country: true } },
            scheduled_changes: {
              include: {
                chargebee_item: true,
                chargebee_price: true,
              },
            },
          },
        });
    }

    return userSubscription;
  }

  // Activate new plan when subscription is cancelled
  async activatePlan(userId: string, subscriptionData: UpdateSubscriptionDto) {
    let userSubscription: any =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          studio: { include: { capacity_settings: true } },
          chargebee: true,
          user: { include: { country: true } },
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
      const newChargebeePriceIds = priceIds.map((priceId) => ({
        item_price_id: priceId,
      }));

      const { subscription, invoice } =
        await this.chargebeeService.activateSubscription(
          subscriptionData.chargebee_id,
          newChargebeePriceIds,
          subStartDate,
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

      const creditStartDate = fromZonedTime(
        startOfDay(creditStartStudioTimezone),
        timezone,
      );

      const creditEndDate = fromZonedTime(
        addMonths(endOfDay(subDays(creditStartStudioTimezone, 1)), 1),
        timezone,
      );

      userSubscription = await this.prismaService.subscription.update({
        where: { user_id: userId },
        data: {
          price_ids: newPriceIds,
          item: subscriptionData.item,
          all_access: allAccessType,
          status: subscription.status,
          start_date: new Date(subscription.current_term_start * 1000),
          end_date: new Date(subscription.next_billing_at * 1000),
          credit_start_date: creditStartDate,
          credit_end_date: creditEndDate,
          activated_date: new Date(subscription.activated_at * 1000),
          next_billing_date: new Date(subscription.next_billing_at * 1000),
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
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
            country: userSubscription.user.country.name,
          },
        );

        // Update user-level membership plan in Segment identify
        await this.analyticsService.identify(userId, {
          plan: userSubscription.chargebee.name,
          membership_status: userSubscription.status,
          // Handle all-access downgrade
          all_access: !!userSubscription.all_access,
          home_studio: userSubscription.studio.name,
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

  private async calculateCouponEndDate(
    coupon: string,
    startDate: Date,
  ): Promise<Date | null> {
    if (!coupon) return null;
    const couponInfo = await this.prismaService.coupon.findUnique({
      where: { chargebee_id: coupon },
    });

    const subscriptionInfo: Partial<SubscriptionResponseDto> = {
      coupon_applied_at: startDate,
    };

    return getCouponEndDate(couponInfo, subscriptionInfo);
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PriceType,
  ScheduledJobType,
  ScheduledSubscriptionChange,
  Subscription,
  SubscriptionItem,
  User,
} from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import {
  addMinutes,
  addMonths,
  endOfDay,
  format,
  isBefore,
  isSameDay,
  isSameMinute,
  startOfDay,
  subDays,
  subMinutes,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { ActivityService } from 'src/activity/activity.service';
import { ActivityType, ActivityTypes } from 'src/activity/types/activityTypes';
import { BookingService } from 'src/booking/booking.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { DoorAccessService } from 'src/door-access/door-access.service';
import { fromTimestampInSeconds } from 'src/helpers/date-converters';
import delay from 'src/helpers/delay';
import { getTimeDifference } from 'src/helpers/get-time-difference';
import { HelperService } from 'src/helpers/helper.service';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { InvoiceService } from 'src/invoice/invoice.service';
import { withRegionalKisiGuard } from 'src/kisi/helpers/kisi-guard.helper';
import { KisiService } from 'src/kisi/kisi.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SegmentEventNames } from 'src/segment/common/events';
import {
  invoiceCommonMetrics,
  kisiCommonMetrics,
} from 'src/segment/common/metrics';
import { sanitizeTrackingIds } from 'src/segment/common/tracking-ids';
import { InvoiceType } from 'src/segment/types/invoiceType';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { StreakService } from 'src/streak/streak.service';
import { StudioService } from 'src/studio/studio.service';
import {
  getCreditEndDate,
  getCreditStartDate,
} from 'src/subscriptions/helpers';
import { PauseService } from 'src/subscriptions/pause/pause.service';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionsService } from 'src/subscriptions/subscriptions.service';
import {
  SubscriptionWithUserStudio,
  SubscriptionWithUserStudioPrice,
} from 'src/subscriptions/types/subscription';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { UpgradeService } from 'src/subscriptions/upgrade/upgrade.service';
import { getFullName } from 'src/users/helpers';
import { UsersService } from 'src/users/users.service';
import { ContentDTO } from './dto/chargebee-webhook.dto';
import { KisiWebhookEvent } from './types/kisi';

@Injectable()
export class WebhookService {
  private static isProd: boolean = true;
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly analyticsService: AnalyticsService,
    private readonly activityService: ActivityService,
    private readonly userService: UsersService,
    private readonly bookingService: BookingService,
    private readonly kisiService: KisiService,
    private readonly studioService: StudioService,
    private readonly invoiceService: InvoiceService,
    private readonly socketlabsService: SocketlabsService,
    private readonly configService: ConfigService,
    private readonly chargebeeService: ChargebeeService,
    private readonly schedulerService: SchedulerService,
    private readonly helperService: HelperService,
    private readonly pauseService: PauseService,
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly subscriptionHelpers: SubscriptionHelper,
    private readonly subscriptionUpgradeService: UpgradeService,
    private readonly notificationService: NotificationsService,
    private readonly doorAccessService: DoorAccessService,
    private readonly subscriptionService: SubscriptionsService,
    private readonly streakService: StreakService,
  ) {
    this.init();
  }

  private async init(): Promise<void> {
    WebhookService.isProd =
      (await this.configService.get('CURRENT_ENV', 'production')) ===
      'production';
  }

  async subscriptionRenewal(data: any) {
    try {
      const subscriptionData = data.subscription;
      const customerData = data.customer;
      const cardData = data.card;
      const invoiceData = data.invoice;

      let subscription: any =
        await this.subscriptionRepository.getSubscriptionByChargebeeId(
          subscriptionData.id,
          {
            include: {
              scheduled_changes: true,
              subscription_items: {
                include: { price: { include: { chargebee: true } } },
                where: { removed_at: null },
              },
              studio: true,
              chargebee: true,
            },
          },
        );

      if (!subscription) return; // early return, if no matching subscription

      const subscriptionItems = subscriptionData.subscription_items;
      const priceIds: string[] = [];

      subscriptionItems.forEach((item: any) => {
        priceIds.push(item.item_price_id);
      });

      // Check if subscription plan is changing
      let subscriptionItem = subscription.item;

      let planChange: ScheduledSubscriptionChange;

      if (subscription.scheduled_changes.length) {
        planChange = subscription.scheduled_changes.find(
          (change: ScheduledSubscriptionChange) =>
            change.old_item !== 'Roaming',
        );

        if (planChange) {
          subscriptionItem = planChange.new_item;

          // Remove old plan from subscription_items
          const oldPlan = subscription.subscription_items.find(
            (item: SubscriptionItem) => item.type === PriceType.PLAN,
          );

          // Older user who have not yet been migrated via script will not have this
          if (oldPlan) {
            await this.prismaService.subscriptionItem.update({
              where: {
                id: oldPlan?.id,
              },
              data: {
                removed_at: new Date(),
              },
            });
          }

          // Create new plan in subscription_items
          await this.prismaService.subscriptionItem.create({
            data: {
              subscription_id: subscription.id,
              type: PriceType.PLAN,
              price_id: planChange.new_price_id,
            },
          });

          await this.prismaService.scheduledSubscriptionChange.delete({
            where: { id: planChange.id },
          });
        }
      }

      const selectedPlan =
        await this.subscriptionHelpers.getSelectedPlan(priceIds);

      if (selectedPlan.item_id !== subscriptionItem) {
        subscriptionItem = selectedPlan.item_id;
      }

      // Check if new plan has less number of classes than previous class
      const isDowngrade =
        selectedPlan.total_class < subscription.chargebee.total_class;

      const isRoaming =
        selectedPlan.entitlements.includes('roaming') ||
        priceIds.find((price) => price.includes('Roaming'));

      const allAccessType = this.subscriptionHelpers.getAllAccessType(
        selectedPlan,
        priceIds,
      );

      const timezone = subscription.studio.timezone;

      // Check NBD and update to 1:00 AM of day, if needed
      let nextBillingDate = fromTimestampInSeconds(
        subscriptionData.next_billing_at,
      );
      let endDate = fromTimestampInSeconds(subscriptionData.current_term_end);

      const { next_billing_date, end_date } =
        await this.chargebeeService.adjustNextBillingDate(
          subscription.chargebee_id,
          nextBillingDate,
          endDate,
          timezone,
        );

      nextBillingDate = next_billing_date;
      endDate = end_date;

      // Calculate new Credit dates
      const startDateStudioTimeZone = toZonedTime(
        fromTimestampInSeconds(subscriptionData.current_term_start),
        timezone,
      );
      const creditStartDate = fromZonedTime(
        startOfDay(startDateStudioTimeZone),
        timezone,
      );
      const creditEndDate = fromZonedTime(
        endOfDay(subDays(addMonths(startDateStudioTimeZone, 1), 1)),
        timezone,
      );

      subscription = await this.prismaService.subscription.update({
        where: { chargebee_id: subscriptionData.id },
        data: {
          item: subscriptionItem,
          price_ids: priceIds,
          billing_period: selectedPlan.period_unit,
          start_date: fromTimestampInSeconds(
            subscriptionData.current_term_start,
          ),
          end_date: endDate,
          credit_start_date: creditStartDate,
          credit_end_date: creditEndDate,
          next_billing_date: nextBillingDate,
          all_access: allAccessType,
          coupon: subscriptionData.coupon,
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
              country: {
                include: { door_access_provider: true },
              },
            },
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

      if (!isRoaming) {
        const removeRoamingChange = subscription.scheduled_changes.find(
          (change: ScheduledSubscriptionChange) =>
            change.old_item === 'Roaming',
        );

        if (removeRoamingChange) {
          await this.prismaService.scheduledSubscriptionChange.delete({
            where: { id: removeRoamingChange.id },
          });

          const roamingItem = subscription.subscription_items.find(
            (item: SubscriptionItem) => item.type === PriceType.ADDON,
          );

          // Older user who have not yet been migrated via script will not have this
          if (roamingItem) {
            await this.prismaService.subscriptionItem.update({
              where: {
                id: roamingItem?.id,
              },
              data: {
                removed_at: new Date(),
              },
            });
          }

          // Update Kisi access groups on remove Roaming (only if Kisi is the door access provider)
          try {
            await withRegionalKisiGuard(
              subscription.user,
              async (countryCode: string) => {
                await this.kisiService.updateRoles(
                  subscription.user.kisi_id,
                  countryCode,
                  {
                    allAccess: false,
                    group_id: parseInt(subscription.studio.kisi_group_id),
                  },
                );
              },
            );
          } catch (error) {
            Sentry.getCurrentScope()
              .setTransactionName('Chargebee Webhook - Kisi update roles error')
              .captureException(error);
          }
        }
      }

      // Update user credits total and card data (if exists)
      let userUpdateData: any = { regular_credits: selectedPlan.total_class };

      if (cardData) {
        userUpdateData = {
          ...userUpdateData,
          card_type: cardData.card_type,
          masked_card_number: cardData.masked_number,
          card_exp_month: cardData.expiry_month,
          card_exp_year: cardData.expiry_year,
        };
      }

      const user: User = await this.prismaService.user.update({
        where: { chargebee_id: customerData.id },
        data: userUpdateData,
      });

      if (isDowngrade) {
        try {
          // Remove excess bookings within the new credit period
          this.bookingService.removeExcessBookings(
            subscription.user_id,
            selectedPlan.total_class,
            creditStartDate,
            creditEndDate,
          );
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Error while removing excess bookings')
            .captureException(error);

          console.log('Error while removing excess bookings: ', error);
        }
      }

      // Resolve Kisi access + send plan change email, analytics after all other renewal ops are done
      // Set annual plan cron, if needed
      if (planChange) {
        // Subscription has been updated by this point - see line 235
        const isAnnual = subscription.billing_period === 'year';

        // resolve webhook for subscription upgrade
        await this.subscriptionUpgradeService.upgradeWebhookResolver(
          subscription.user_id,
          priceIds,
          { isAnnual },
        );
      }

      try {
        const showSalesTax =
          subscription.user?.country?.show_sales_tax ?? false;
        const estimateBillDetails =
          await this.subscriptionService.createNextBillingEstimate(
            subscription.chargebee_id,
            showSalesTax,
            { subscription },
          );

        await this.analyticsService.track(
          'RENEW_SUB',
          { userId: user.id },
          {
            studio_id: subscription.studio_id,
            studio: subscription.studio.name,
            plan: subscription.chargebee.name,
            plan_cadence: subscription.billing_period,
            all_access: !!subscription.all_access,
            activated_date: subscription.activated_date,
            membership_end_date: subscription.end_date,
            membership_start_date: subscription.start_date,
            country: subscription.user.country.name,
            amount: invoiceData.sub_total + invoiceData.tax,
            tax: invoiceData.tax,
            invoice_number: invoiceData.id,
            member: user.email,
            products: priceIds,
            region_code: subscription.user.country.country_code,
            region: subscription.user.country.name,
          },
        );

        // Update user-level membership status and plan in Segment identify
        await this.analyticsService.identify(user.id, {
          membership_status: SubscriptionStatus.ACTIVE,
          plan: subscription.chargebee.name,
          // Handle all-access downgrade
          all_access: !!subscription.all_access,
          home_studio: subscription.studio.name,
          plan_cadence: subscription.billing_period,
          renewal_date: subscription.next_billing_date,
          renewal_amount: estimateBillDetails?.total ?? 0,
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Chargebee Webhook - Segment error')
          .captureException(error);
      }

      if (invoiceData) {
        // Save Invoice
        await this.invoiceService.createOrUpdate(invoiceData);

        // Save transaction
        for (const transaction of invoiceData.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoiceData,
            transaction,
          );
        }
      }
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
      return;
    }
  }

  // This webhook only triggers for free trial conversions
  async subscriptionActivated(data: any) {
    try {
      const subscriptionData = data.subscription;
      const invoiceData = data.invoice;
      const customerData = data.customer;

      const subscription =
        await this.subscriptionRepository.getSubscriptionByChargebeeId(
          subscriptionData.id,
          {
            include: {
              studio: true,
              user: { include: { country: true, inviter: true } },
              subscription_items: {
                include: { price: { include: { chargebee: true } } },
                where: { removed_at: null },
              },
            },
          },
        );

      if (!subscription) return;

      // Update subscription dates, status
      const startDate = new Date(subscriptionData.current_term_start * 1000);
      let nextBillingDate = new Date(subscriptionData.next_billing_at * 1000);
      let endDate = new Date(subscriptionData.current_term_end * 1000);

      // Update NBD to 1AM, if needed
      const { next_billing_date, end_date } =
        await this.chargebeeService.adjustNextBillingDate(
          subscription.chargebee_id,
          nextBillingDate,
          endDate,
          subscription.studio.timezone,
        );

      nextBillingDate = next_billing_date;
      endDate = end_date;

      const couponEndDate: Date | null =
        await this.subscriptionRepository.calculateCouponEndDate(
          subscription.coupon,
          startDate,
        );

      const updatedSubscription =
        await this.subscriptionRepository.updateByUserId(subscription.user_id, {
          status: subscriptionData.status,
          next_billing_date: nextBillingDate,
          start_date: startDate,
          end_date: endDate,
          activated_date: subscriptionData.activated_at
            ? fromTimestampInSeconds(subscriptionData.activated_at)
            : startDate,
          credit_start_date: getCreditStartDate(
            startDate,
            subscription.studio.timezone,
          ),
          credit_end_date: getCreditEndDate(
            startDate,
            subscription.studio.timezone,
          ),
          coupon_applied_at: subscription.coupon ? startDate : null,
          coupon_expire_at: couponEndDate,
        });

      const priceIds = subscriptionData.subscription_items.map(
        (item: any) => item.item_price_id,
      );

      const selectedPlan =
        await this.subscriptionHelpers.getSelectedPlan(priceIds);

      const user = await this.prismaService.user.update({
        where: { chargebee_id: customerData.id },
        data: {
          regular_credits: selectedPlan.total_class,
        },
      });

      // Set annual cron, if needed
      if (subscription.billing_period === 'year') {
        let executeAt: Date = updatedSubscription.credit_end_date;

        if (subscription.user.email.includes('prontotest.com')) {
          executeAt = addMinutes(new Date(), 10);
        }

        this.schedulerService.createOrUpdateSchedule(
          executeAt,
          ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
          true,
          {
            subscription_id: updatedSubscription.id,
          },
        );
      }

      // Save invoice - invoice is optional in this webhook (such as for 100% discount members)
      if (invoiceData?.id) {
        await this.invoiceService.createOrUpdate(invoiceData);
        for (const transaction of invoiceData.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoiceData,
            transaction,
          );
        }
      }

      // Make Segment call
      try {
        await this.analyticsService.track(
          SegmentEventNames.FREE_TRIAL_CONVERSION,
          { userId: user.id },
          {
            studio_id: subscription.studio_id,
            studio: subscription.studio.name,
            plan: selectedPlan.name,
            plan_cadence: updatedSubscription.billing_period,
            all_access: !!updatedSubscription.all_access,
            activated_date: updatedSubscription.activated_date,
            membership_end_date: subscription.end_date,
            membership_start_date: subscription.start_date,
            renewal_date: subscription.next_billing_date,
            country: subscription.user.country.name,
            // subscription.next_billing_date will either be next month (if instant upgrade)
            // or it will be the old next_billing_date, which corresponds to the free trial end date
            conversion_type: isBefore(
              new Date(),
              subscription.next_billing_date,
            )
              ? 'early'
              : 'organic',
            invite_flow_type:
              subscription.user?.inviter?.invite_flow_type ?? null,
            region_code: subscription.user.country.country_code,
            region: subscription.user.country.name,
          },
        );

        await this.analyticsService.track(
          SegmentEventNames.SUB_ACTIVATED,
          { userId: subscription.user.id },
          {
            studio_id: subscription.studio_id,
            studio: subscription.studio.name,
            plan: subscription.subscription_items.find(
              (i: SubscriptionItem) => i.type === PriceType.PLAN,
            ).price.chargebee.name,
            plan_cadence: subscription.billing_period,
            all_access: !!subscription.all_access,
            membership_end_date: subscription.end_date,
            membership_start_date: subscription.start_date,
            membership_status: subscription.status,
            from_trial_subscription: true,
            country: subscription.user.country.name,
            invite_flow_type:
              subscription.user?.inviter?.invite_flow_type ?? null,
            region_code: subscription.user.country.country_code,
            region: subscription.user.country.name,
          },
        );

        // Update user-level membership status in Segment identify
        await this.analyticsService.identify(user.id, {
          membership_status: subscriptionData.status,
          currently_free_trial: false,
        });

        // Send Facebook CAPI event for trial conversion
        const capiPlanItem = subscription.subscription_items.find(
          (i: SubscriptionItem) => i.type === PriceType.PLAN,
        );
        await this.analyticsService.track(
          SegmentEventNames.ORDER_COMPLETED,
          { userId: subscription.user.id },
          {
            action_source: 'website',
            event_time: new Date(),
            user_data: {
              ...sanitizeTrackingIds(subscription.click_ids),
              ...sanitizeTrackingIds(subscription.browser_ids),
              em: subscription.user.email.toLowerCase(),
              fn: subscription.user.first_name.toLowerCase(),
              ln: subscription.user.last_name?.toLowerCase(),
              db: format(subscription.user.birth_date, 'yyyyMMdd'),
              ph: subscription.user.phone,
              country: subscription.user.country.country_code.toLowerCase(),
              postcode: subscription.user.postcode,
              client_user_agent: subscription.client_user_agent,
              region_code: subscription.user.country.country_code,
              region: subscription.user.country.name,
            },
            content_ids: subscription.subscription_items.map(
              (i) => i.price.price_id,
            ),
            content_type: 'product',
            description: capiPlanItem.price.chargebee.name,
            currency: capiPlanItem.price.currency,
            value: capiPlanItem.price.price / 100.0,
          },
        );
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Chargebee Webhook - Segment error')
          .captureException(error);
      }
    } catch (error) {
      console.error(error);
      Sentry.getCurrentScope()
        .setTransactionName('Chargebee Webhook - Activate Subscription')
        .captureException(error);
    }
  }

  async subscriptionCancelled(data: any) {
    try {
      const subscriptionData = data.subscription;
      const customerData = data.customer;

      const initialSubscription =
        await this.prismaService.subscription.findUniqueOrThrow({
          where: { chargebee_id: subscriptionData.id },
        });

      if (initialSubscription.coupon) {
        try {
          await this.chargebeeService.removeCoupons(subscriptionData.id);
        } catch (error) {
          Sentry.withScope((scope) => {
            scope.setTransactionName(
              'Chargebee Webhook - Remove Coupons error',
            );
            Sentry.captureException(error);
          });
        }
      }

      const subData: Partial<Subscription> = {
        status: SubscriptionStatus.CANCELED,
        cancelled_at: new Date(),
      };

      if (initialSubscription.coupon) {
        subData.coupon = null;
        subData.coupon_applied_at = null;
        subData.coupon_expire_at = null;
      }

      const subscription = await this.prismaService.subscription.update({
        where: { chargebee_id: subscriptionData.id },
        data: subData,
        include: {
          studio: true,
          user: {
            include: {
              country: { include: { door_access_provider: true } },
              inviter: true,
            },
          },
          chargebee: true,
        },
      });

      const user = await this.prismaService.user.update({
        where: { chargebee_id: customerData.id },
        data: {
          regular_credits: 0,
        },
      });

      // Remove future bookings, if any
      // Don't send email, since that depends on cancellation cause
      await this.bookingService.removeBookingsAfterDate(
        user.id,
        await this.helperService.getCurrentDate(),
      );

      // Remove any scheduled changes - handles instant cancellations via AD
      await this.prismaService.scheduledSubscriptionChange.deleteMany({
        where: { subscription_id: subscription.id },
      });

      const isRoaming = !!subscription?.all_access;

      // Remove Kisi access (only if Kisi is the door access provider)
      try {
        await withRegionalKisiGuard(subscription.user, async () => {
          await this.kisiService.updateUserAccess(
            subscription.user.kisi_id,
            false,
          );
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Chargebee Webhook - Kisi error')
          .captureException(error);
      }

      // Revoke door access (handles all providers including Verkada)
      try {
        await this.doorAccessService.revokeUser(subscription.user);
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Chargebee Webhook - Door Access error');
          Sentry.captureException(error);
        });
        // Log error but don't fail webhook processing
        console.error(
          `Failed to revoke door access for user ${user.id}:`,
          error,
        );
      }

      // Make Segment call
      try {
        await this.analyticsService.track(
          'SUB_CANCELLED',
          { userId: user.id },
          {
            studio_id: subscription.studio_id,
            studio: subscription.studio.name,
            plan: subscription.chargebee.name,
            plan_cadence: subscription.billing_period,
            all_access: isRoaming,
            cancel_date: subscription.cancelled_at,
            membership_end_date: subscription.end_date,
            membership_start_date: subscription.start_date,
            country: subscription.user.country.name,
            is_free_trial:
              initialSubscription.status === SubscriptionStatus.IN_TRIAL,
            invite_flow_type:
              subscription.user?.inviter?.invite_flow_type ?? null,
            region_code: subscription.user.country.country_code,
            region: subscription.user.country.name,
          },
        );

        // Track free trial cancellation event
        // We use initial_status as a fallback since if the user "Scheduled" a cancellation, then
        // the `status` itself will be `non_renewing`
        // Instant cancellations by admin will still have `status` as 'in_trial'
        if (
          initialSubscription.status === SubscriptionStatus.IN_TRIAL ||
          initialSubscription.initial_status === SubscriptionStatus.IN_TRIAL
        ) {
          await this.analyticsService.track(
            SegmentEventNames.FREE_TRIAL_CANCELLED,
            { userId: user.id },
            {
              studio_id: subscription.studio_id,
              studio: subscription.studio.name,
              all_access: isRoaming,
              cancel_date: subscription.cancelled_at,
              membership_end_date: subscription.end_date,
              membership_start_date: subscription.start_date,
              country: subscription.user.country.name,
              is_free_trial: true,
              invite_flow_type:
                subscription.user?.inviter?.invite_flow_type ?? null,
              region_code: subscription.user.country.country_code,
              region: subscription.user.country.name,
            },
          );
        }

        // Update user-level membership status in Segment identify
        await this.analyticsService.identify(user.id, {
          membership_status: SubscriptionStatus.CANCELED,
          currently_free_trial: false,
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Chargebee Webhook - Segment error')
          .captureException(error);
      }

      return;
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
      return;
    }
  }

  async paymentFailed(data: any) {
    try {
      const subscriptionData = data.subscription;
      const invoiceData = data.invoice;
      const transactionData = data.transaction;

      const subscription =
        await this.subscriptionRepository.getSubscriptionByChargebeeId(
          subscriptionData?.id,
          {
            include: {
              user: {
                include: {
                  country: { include: { door_access_provider: true } },
                },
              },
              scheduled_changes: true,
              chargebee: { include: { item_details: true } },
            },
          },
        );

      // If subscription exists carry out renewal failure actions
      if (subscription) {
        // Update Kisi access
        try {
          await withRegionalKisiGuard(subscription.user, async () => {
            await this.kisiService.updateUserAccess(
              subscription.user.kisi_id,
              false,
            );
          });
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Chargebee Webhook - Kisi error')
            .captureException(error);
        }

        // Make segment calls
        try {
          const { metrics } = await kisiCommonMetrics(subscription.user.email);

          await this.analyticsService.track(
            'DISABLE_KISI_FAILED_RENEWAL',
            { userId: subscription.user.id },
            {
              ...metrics,
              current_invoice_status: 'payment_due',
              access_enabled: false,
            },
          );

          // Update user-level membership status in Segment identify
          await this.analyticsService.identify(subscription.user.id, {
            membership_status: SubscriptionStatus.ACTIVE, // dunning subscriptions are still active
          });
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Chargebee Webhook - Segment error')
            .captureException(error);
        }

        // Send payment failed email
        await this.socketlabsService.sendPaymentFailedEmail(subscription.user, {
          cta_link: `${this.configService.get('CLIENT_URL')}/payments`,
        });
      }

      // Save Invoice
      const invoice = await this.invoiceService.createOrUpdate(
        invoiceData,
        transactionData,
      );

      // Save transaction
      for (const transaction of invoiceData.linked_payments) {
        await this.invoiceService.createOrUpdateTransaction(
          invoiceData,
          transaction,
        );
      }

      // Record invoice payment
      try {
        const metrics: any = invoiceCommonMetrics(invoice);

        if (subscription) {
          metrics.item = isSameDay(invoice.created_at, subscription.created_at)
            ? InvoiceType.NEW_SIGNUP
            : InvoiceType.RENEWAL;

          metrics.plan = subscription.chargebee.name;
          metrics.plan_cadence = subscription.billing_period;
        } else {
          metrics.item = InvoiceType.ONE_TIME_CHARGE;
        }

        await this.analyticsService.track(
          'INVOICE_PAYMENT_FAILED',
          { userId: invoice.user_id },
          metrics,
        );

        // Record at user identify level if there is an overdue payment
        const pendingInvoices =
          await this.invoiceService.findAllPendingTransactions(invoice.user_id);

        await this.analyticsService.identify(invoice.user_id, {
          invoice_overdue: pendingInvoices.length > 0,
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Chargebee Webhook - Segment error')
          .captureException(error);
      }
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
      return;
    }
  }

  async paymentSucceeded(data: any) {
    try {
      // data.subscription only exists for subscription related (i.e. renewal) payments
      const subscriptionData = data.subscription;
      const invoiceData = data.invoice;
      const transactionData = data.transaction;

      const subscription =
        await this.subscriptionRepository.getSubscriptionByChargebeeId(
          subscriptionData?.id ?? '',
          {
            include: {
              user: {
                include: {
                  country: { include: { door_access_provider: true } },
                },
              },
              scheduled_changes: true,
              chargebee: { include: { item_details: true } },
            },
          },
        );

      if (subscription) {
        // Update Kisi access (only if Kisi is the door access provider)
        try {
          await withRegionalKisiGuard(subscription.user, async () => {
            await this.kisiService.updateUserAccess(
              subscription.user.kisi_id,
              true,
            );
          });
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Chargebee Webhook - Kisi error')
            .captureException(error);
        }

        // Make segment calls
        try {
          const { metrics } = await kisiCommonMetrics(subscription.user.email);

          await this.analyticsService.track(
            'ENABLE_KISI_INVOICE_PAID',
            { userId: subscription.user.id },
            {
              ...metrics,
              current_invoice_status: 'paid',
              access_enabled: true,
            },
          );
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Chargebee Webhook - Segment error')
            .captureException(error);
        }
      }

      // Save Invoice
      const invoice = await this.invoiceService.createOrUpdate(
        invoiceData,
        transactionData,
      );

      // Save transaction
      for (const transaction of invoiceData.linked_payments) {
        await this.invoiceService.createOrUpdateTransaction(
          invoiceData,
          transaction,
        );
      }

      // Record invoice payment
      try {
        const metrics: any = invoiceCommonMetrics(invoice);

        if (subscription) {
          metrics.item = isSameDay(invoice.created_at, subscription.created_at)
            ? InvoiceType.NEW_SIGNUP
            : InvoiceType.RENEWAL;

          metrics.plan = subscription.chargebee.name;
          metrics.plan_cadence = subscription.billing_period;
        } else {
          metrics.item = InvoiceType.ONE_TIME_CHARGE;
        }

        await this.analyticsService.track(
          'INVOICE_PAYMENT_SUCCEEDED',
          { userId: invoice.user_id },
          metrics,
        );

        // Record at user identify level if there is an overdue payment
        const pendingInvoices =
          await this.invoiceService.findAllPendingTransactions(invoice.user_id);

        await this.analyticsService.identify(invoice.user_id, {
          invoice_overdue: pendingInvoices.length > 0,
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Chargebee Webhook - Segment error')
          .captureException(error);
      }
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
      return;
    }
  }

  /** Record refunds for Segment tracking */
  async paymentRefunded(data: any) {
    try {
      // data.subscription only exists for subscription related (i.e. renewal) payments
      const subscriptionData = data.subscription;
      const invoiceData = data.invoice;
      const transactionData = data.transaction;
      const creditNote = data.credit_note;

      const subscription =
        await this.subscriptionRepository.getSubscriptionByChargebeeId(
          subscriptionData?.id ?? '',
          {
            include: {
              user: true,
              scheduled_changes: true,
              chargebee: { include: { item_details: true } },
            },
          },
        );

      // Save Invoice
      const invoice = await this.invoiceService.createOrUpdate(
        invoiceData,
        transactionData,
        creditNote,
      );

      // Save transaction
      for (const transaction of invoiceData.linked_payments) {
        await this.invoiceService.createOrUpdateTransaction(
          invoiceData,
          transaction,
        );
      }

      // Save credit note
      await this.invoiceService.createOrUpdateTransaction(
        invoiceData,
        transactionData,
        {
          transactionType:
            invoice.refunded_amount < invoice.sub_total + invoice.tax
              ? 'partial_refund'
              : 'full_refund',
        },
      );

      // Record invoice payment
      try {
        const metrics: any = invoiceCommonMetrics(invoice);

        if (subscription) {
          metrics.item = isSameDay(invoice.created_at, subscription.created_at)
            ? InvoiceType.NEW_SIGNUP
            : InvoiceType.RENEWAL;

          metrics.plan = subscription.chargebee.name;
          metrics.plan_cadence = subscription.billing_period;
        } else {
          metrics.item = InvoiceType.ONE_TIME_CHARGE;
        }

        // Overwrite paid_date to refund date, based on credit_note in the webhook
        if (creditNote.id) {
          metrics.paid_date = new Date(creditNote.refunded_at * 1000);
        }

        await this.analyticsService.track(
          'INVOICE_PAYMENT_REFUNDED',
          { userId: invoice.user_id },
          metrics,
        );

        // Record at user identify level if there is an overdue payment
        const pendingInvoices =
          await this.invoiceService.findAllPendingTransactions(invoice.user_id);

        await this.analyticsService.identify(invoice.user_id, {
          invoice_overdue: pendingInvoices.length > 0,
        });
      } catch (error) {
        Sentry.getCurrentScope()
          .setTransactionName('Chargebee Webhook - Segment error')
          .captureException(error);
      }
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
      return;
    }
  }

  async recordKisiActivity(data: KisiWebhookEvent) {
    try {
      if (!data?.actor_email) {
        throw new Error('No email on kisi webhook data.');
      }

      const user = (await this.userService.findUserWithInviter(
        data.actor_email,
      )) as any;
      if (!user) throw new Error('No user found');

      const existingEvent = await this.activityService.findByEventId(data.uuid);
      if (existingEvent) throw new Error('Event already exists');

      let studio = await this.studioService.findByKisiPlaceId(
        String(data?.place_id),
      );

      // Only if the studio cannot be found by place_id,
      // try to find it by group / door ID
      if (!studio) {
        let kisiGroup = await this.kisiService.getPlaceGroup(data.place_id);

        // Fallback to using door ID to get group
        if (!kisiGroup) {
          kisiGroup = await this.kisiService.getDoorGroup(data.object_id);
        }

        studio = await this.studioService.findByKisiGroupId(
          String(kisiGroup?.id),
        );
      }

      const status = data.success ? 'success' : 'failed';

      const activity: any = {
        user_id: user.id,
        type: `${data.type}.${status}`,
        status,
        event_name: ActivityTypes[`${data.type}.${status}`],
        created_at: data.created_at,
        event_id: data.uuid,
        event_data: data,
      };

      if (studio) {
        activity.event_data.studio = studio.name;
        activity.event_data.studio_id = studio.id;
      }

      // Find bookings by day
      const bookingsForDay = await this.bookingService.findBookingsByDate(
        user.id,
        data.created_at,
        data.created_at,
        { timezone: studio?.timezone },
      );

      // Filter by class time window
      // (start_time - 30mins) < now < end_time
      // Also filter for consecutive classes
      const filteredBookings = bookingsForDay.filter((booking, index) => {
        // booking.date is already at class start_time
        const bookingEndTime = addMinutes(
          booking.date,
          getTimeDifference(booking.class.start_time, booking.class.end_time),
        );

        // Check for consecutive classes, by seeing if the prev index fits the criteria
        const prevClass = index === 0 ? null : bookingsForDay[index - 1];
        let isPrevClassCheckedIn = false;

        if (prevClass) {
          const prevClassEndTime = addMinutes(
            prevClass.date,
            getTimeDifference(
              prevClass.class.start_time,
              prevClass.class.end_time,
            ),
          );

          isPrevClassCheckedIn =
            prevClass.studio_id === studio?.id &&
            isBefore(subMinutes(prevClass.date, 30), data.created_at) &&
            isBefore(data.created_at, prevClassEndTime) &&
            isSameMinute(prevClassEndTime, booking.date);
        }

        const shouldCheckInClass =
          booking.studio_id === studio?.id &&
          isBefore(subMinutes(booking.date, 30), data.created_at) &&
          isBefore(data.created_at, bookingEndTime);

        return isPrevClassCheckedIn || shouldCheckInClass;
      });

      // Check-in user for all matching classes
      // Consecutive bookings will both be checked-in at once
      if (filteredBookings.length) {
        let classAttended = false;
        const classAttendedBefore =
          await this.activityService.hasUserAttendedAnyClass(user.id);

        await Promise.all(
          filteredBookings.map(async (booking) => {
            // Only update successful unlock events
            if (activity.type === ActivityType.LOCK_UNLOCK_SUCCESS) {
              // Update booking_created activity to booked and attended
              const bookingActivity = booking.activity.find(
                (item) =>
                  item.type === ActivityType.BOOKING_CREATED ||
                  item.type === ActivityType.BOOKING_ATTENDED,
              );

              if (
                bookingActivity &&
                bookingActivity.type === ActivityType.BOOKING_CREATED
              ) {
                await this.activityService.update(bookingActivity.id, {
                  ...activity,
                  event_name: ActivityTypes[ActivityType.BOOKING_ATTENDED],
                  type: ActivityType.BOOKING_ATTENDED,
                });

                classAttended = true;
              }
            } else {
              // Create new activity with unlock failed event
              activity.booking_id = booking.id;
              await this.activityService.create(activity);
            }
          }),
        );

        // Provide non expiry credits to the referrer if invited user attended class for the first time
        if (user.inviter && classAttended && !classAttendedBefore) {
          await this.giveCreditsToReferrer(user);
        }

        if (classAttended && filteredBookings.length > 0) {
          const lastBooking = filteredBookings[filteredBookings.length - 1];
          void this.schedulerService.schedulePostClassCelebration({
            userId: user.id,
            booking: lastBooking,
          });
        }

        if (classAttended) {
          await this.activityService.handleClassAttendanceSideEffects(
            user.id,
            { id: studio.id, timezone: studio.timezone },
            'Kisi Webhook',
          );
        }
      } else {
        // Create new activity, without booking
        await this.activityService.create(activity);
      }

      // Make segment calls
      const properties: any = {
        entry_time: data.created_at,
        unlock_status: status,
      };

      if (studio) {
        properties.studio = studio.name;
        properties.studio_id = studio.id;
      }

      if (data.object_type === 'Lock') {
        properties.door = data.object_name;
        properties.door_id = data.object_id;
      }

      let eventName = 'DOOR_UNLOCK';

      if (status === 'failed') {
        eventName = 'DOOR_UNLOCK_FAILED';

        // Add Kisi failed unlock properties
        properties.kisi_error_code = data.error_code;
        properties.kisi_error_code_text = data.error_message;
      }

      const { metrics } = await kisiCommonMetrics(user.email);

      await this.analyticsService.track(
        eventName,
        { userId: user.id },
        {
          ...metrics,
          ...properties,
        },
      );
    } catch (error) {
      console.log(error);
      Sentry.getCurrentScope()
        .setTransactionName('Kisi Webhook Error.')
        .captureException(error);

      return;
    }
  }

  async subscriptionPaused(chargebeeContent: ContentDTO) {
    const { subscription } = chargebeeContent;
    console.log(
      `WebhookService::subscriptionPaused - resolve pause webhook hits`,
    );
    if (!WebhookService.isProd) {
      console.log(`Is not prod env. so ....delaying`);
      await delay(5000); // wait to finish the time travel
    }

    try {
      await this.pauseService.resolvePauseWebhook(subscription.id);
    } catch (error) {
      console.log(error);
      Sentry.getCurrentScope()
        .setTransactionName('Pause Start Webhook Error.')
        .captureException(error);

      return;
    }
  }

  async subscriptionResumed(chargebeeContent: ContentDTO) {
    const { subscription } = chargebeeContent;

    try {
      await this.pauseService.resolveSubscriptionResumeWebhook(subscription.id);
    } catch (error) {
      console.log(error);
      Sentry.getCurrentScope()
        .setTransactionName('Pause Resume Webhook Error.')
        .captureException(error);

      return;
    }
  }

  async futureSubscriptionStarted(chargebeeContent: ContentDTO) {
    try {
      const subscriptionData = chargebeeContent.subscription;
      const invoiceData = chargebeeContent.invoice;

      const subscription: SubscriptionWithUserStudio =
        await this.subscriptionRepository.getSubscriptionByChargebeeId(
          subscriptionData.id,
          {
            include: {
              studio: true,
              user: true,
            },
          },
        );

      if (!subscription) return;

      const isTrial = subscriptionData.status === SubscriptionStatus.IN_TRIAL;

      // Update subscription dates, status
      let startDate = new Date(subscriptionData.current_term_start * 1000);
      let nextBillingDate = new Date(subscriptionData.next_billing_at * 1000);
      let endDate = new Date(subscriptionData.current_term_end * 1000);

      if (isTrial) {
        startDate = new Date(subscriptionData.trial_start * 1000);
        endDate = new Date(subscriptionData.trial_end * 1000);
      }

      // Update NBD to 1AM, if needed
      const { next_billing_date, end_date } =
        await this.chargebeeService.adjustNextBillingDate(
          subscription.chargebee_id,
          nextBillingDate,
          endDate,
          subscription.studio.timezone,
          { isTrial },
        );

      nextBillingDate = next_billing_date;
      endDate = end_date;

      const couponEndDate: Date | null =
        await this.subscriptionRepository.calculateCouponEndDate(
          subscription.coupon,
          startDate,
        );

      const updatedSubscription: SubscriptionWithUserStudioPrice =
        await this.subscriptionRepository.updateByUserId(
          subscription.user_id,
          {
            status: subscriptionData.status,
            next_billing_date: nextBillingDate,
            start_date: startDate,
            end_date: endDate,
            ...(!isTrial && {
              activated_date: subscriptionData.activated_at
                ? fromTimestampInSeconds(subscriptionData.activated_at)
                : startDate,
            }),
            credit_start_date: getCreditStartDate(
              startDate,
              subscription.studio.timezone,
            ),
            credit_end_date: getCreditEndDate(
              startDate,
              subscription.studio.timezone,
              { isTrial },
            ),
            coupon_applied_at: subscription.coupon ? startDate : null,
            coupon_expire_at: couponEndDate,
          },
          {
            include: {
              user: {
                include: {
                  country: { include: { door_access_provider: true } },
                  inviter: true,
                },
              },
              studio: true,
              subscription_items: {
                include: { price: { include: { chargebee: true } } },
                where: { removed_at: null },
              },
            },
          },
        );

      // Set annual cron, if needed
      if (subscription.billing_period === 'year') {
        let executeAt: Date = updatedSubscription.credit_end_date;

        if (subscription.user.email.includes('prontotest.com')) {
          executeAt = addMinutes(new Date(), 10);
        }

        this.schedulerService.createOrUpdateSchedule(
          executeAt,
          ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
          true,
          {
            subscription_id: updatedSubscription.id,
          },
        );
      }

      // Save invoice - invoice is optional in this webhook (such as for 100% discount/trial members)
      if (invoiceData?.id) {
        await this.invoiceService.createOrUpdate(invoiceData);
        for (const transaction of invoiceData.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoiceData,
            transaction,
          );
        }
      }

      // Grant Kisi access (only if Kisi is the door access provider)
      try {
        await withRegionalKisiGuard(updatedSubscription.user, async () => {
          await this.kisiService.updateUserAccess(
            subscription.user.kisi_id,
            true,
          );
        });
      } catch (error) {
        Sentry.withScope((scope) => {
          scope.setTransactionName('Chargebee Webhook - Kisi error');
          scope.setContext('kisi_grant_access', {
            subscription_id: updatedSubscription.id,
            user_id: updatedSubscription.user.id,
            action: 'grant_access',
          });
          Sentry.captureException(error);
        });
      }

      // Make Segment call
      if (!isTrial) {
        try {
          await this.analyticsService.track(
            SegmentEventNames.SUB_ACTIVATED,
            { userId: updatedSubscription.user.id },
            {
              studio_id: updatedSubscription.studio_id,
              studio: updatedSubscription.studio.name,
              plan: updatedSubscription.subscription_items.find(
                (i: SubscriptionItem) => i.type === PriceType.PLAN,
              ).price.chargebee.name,
              plan_cadence: updatedSubscription.billing_period,
              all_access: !!updatedSubscription.all_access,
              membership_end_date: updatedSubscription.end_date,
              membership_start_date: updatedSubscription.start_date,
              membership_status: updatedSubscription.status,
              from_future_subscription: true,
              country: updatedSubscription.user.country.name,
              invite_flow_type:
                updatedSubscription.user?.inviter?.invite_flow_type ?? null,
              region_code: updatedSubscription.user.country.country_code,
              region: updatedSubscription.user.country.name,
            },
          );

          // Update user-level membership status in Segment identify
          await this.analyticsService.identify(updatedSubscription.user.id, {
            membership_status: updatedSubscription.status,
          });

          // Send Facebook CAPI event for future subscription conversion
          const capiPlanItem = updatedSubscription.subscription_items.find(
            (i: SubscriptionItem) => i.type === PriceType.PLAN,
          );
          await this.analyticsService.track(
            SegmentEventNames.ORDER_COMPLETED,
            { userId: updatedSubscription.user.id },
            {
              action_source: 'website',
              event_time: new Date(),
              user_data: {
                ...sanitizeTrackingIds(updatedSubscription.click_ids),
                ...sanitizeTrackingIds(updatedSubscription.browser_ids),
                em: updatedSubscription.user.email.toLowerCase(),
                fn: updatedSubscription.user.first_name.toLowerCase(),
                ln: updatedSubscription.user.last_name?.toLowerCase(),
                db: format(updatedSubscription.user.birth_date, 'yyyyMMdd'),
                ph: updatedSubscription.user.phone,
                country:
                  updatedSubscription.user.country.country_code.toLowerCase(),
                postcode: updatedSubscription.user.postcode,
                client_user_agent: updatedSubscription.client_user_agent,
                region_code: updatedSubscription.user.country.country_code,
                region: updatedSubscription.user.country.name,
              },
              content_ids: updatedSubscription.subscription_items.map(
                (i) => i.price.price_id,
              ),
              content_type: 'product',
              description: capiPlanItem.price.chargebee.name,
              currency: capiPlanItem.price.currency,
              value: capiPlanItem.price.price / 100.0,
            },
          );
        } catch (error) {
          Sentry.getCurrentScope()
            .setTransactionName('Chargebee Webhook - Segment error')
            .captureException(error);
        }
      }
    } catch (error) {
      console.error(error);
      Sentry.getCurrentScope()
        .setTransactionName('Chargebee Webhook - Start Subscription')
        .captureException(error);
    }
  }

  private async giveCreditsToReferrer(user: any) {
    await this.prismaService.user.update({
      where: { id: user.inviter.inviter_id },
      data: {
        non_expiring_credits: { increment: 3 },
      },
    });

    const referrer = await this.userService.findUserById(
      user.inviter.inviter_id,
    );

    await this.notificationService.create({
      user_id: referrer.id,
      title: 'You have earned 3 class credits',
      description: `${getFullName(user)} has just finished their first class at a Pronto Pilates Studio! 
        We have credited your account with 3 non-expiry class credits.
      `,
    });

    try {
      await this.socketlabsService.sendReferralCreditsGivenEmail(referrer, {
        invitee_full_name: `${user.first_name} ${user.last_name}`,
        invitee_first_name: user.first_name,
        cta_link: `${this.configService.get('CLIENT_URL')}/credits`,
      });
    } catch (emailError) {
      Sentry.getCurrentScope()
        .setTransactionName('Referral Credits - Email error')
        .captureException(emailError);
    }
  }
}

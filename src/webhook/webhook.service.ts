import { Injectable } from '@nestjs/common';
import { ChargebeeInfo, User } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { ActivityService } from 'src/activity/activity.service';
import { UsersService } from 'src/users/users.service';
import { BookingService } from 'src/booking/booking.service';
import { KisiService } from 'src/kisi/kisi.service';
import { StudioService } from 'src/studio/studio.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { ActivityTypes } from 'src/activity/types/activityTypes';
import { kisiCommonMetrics } from 'src/segment/common/metrics';
import { addMinutes, isBefore, subMinutes } from 'date-fns';

@Injectable()
export class WebhookService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly analyticsService: AnalyticsService,
    private readonly activityService: ActivityService,
    private readonly userService: UsersService,
    private readonly bookingService: BookingService,
    private readonly kisiService: KisiService,
    private readonly studioService: StudioService,
    private readonly invoiceService: InvoiceService,
  ) {}

  async subscriptionRenewal(data: any) {
    try {
      const subscriptionData = data.subscription;
      const customerData = data.customer;
      const cardData = data.card;
      const invoiceData = data.invoice;

      const subscriptionItems = subscriptionData.subscription_items;
      const priceIds: string[] = [];

      subscriptionItems.forEach((item: any) => {
        priceIds.push(item.item_price_id);
      });

      let subscription: any = await this.prismaService.subscription.findUnique({
        where: { chargebee_id: subscriptionData.id },
        include: {
          scheduled_changes: true,
        },
      });

      if (!subscription) return;

      subscription = await this.prismaService.subscription.update({
        where: { chargebee_id: subscriptionData.id },
        data: {
          item: subscription.scheduled_changes.length
            ? subscription.scheduled_changes.find(
                (change: any) => change.old_item !== 'Roaming',
              ).new_item
            : subscription.item,
          price_ids: priceIds,
          start_date: new Date(subscriptionData.current_term_start * 1000),
          end_date: new Date(subscriptionData.current_term_end * 1000),
          activated_date: new Date(subscriptionData.activated_at * 1000),
          next_billing_date: new Date(subscriptionData.next_billing_at * 1000),
        },
        include: {
          studio: true,
          chargebee: { include: { item_details: true } },
          user: { include: { country: true } },
        },
      });

      // Update Kisi access groups on remove Roaming
      await this.kisiService.updateRoles(subscription.user.kisi_id, {
        allAccess: false,
        group_id: parseInt(subscription.studio.kisi_group_id),
      });

      const currentPlan: ChargebeeInfo =
        await this.prismaService.chargebeeInfo.findUnique({
          where: { item_id: subscription.item },
        });

      const user: User = await this.prismaService.user.update({
        where: { chargebee_id: customerData.id },
        data: {
          card_type: cardData.card_type,
          masked_card_number: cardData.masked_number,
          card_exp_month: cardData.expiry_month,
          card_exp_year: cardData.expiry_year,
          regular_credits: currentPlan.total_class,
        },
      });

      await this.analyticsService.track(
        'RENEW_SUB',
        { userId: user.id },
        {
          studio_id: subscription.studio_id,
          studio: subscription.studio.name,
          plan: subscription.chargebee.name,
          plan_cadence: subscription.billing_period,
          all_access: !!subscription.price_ids.find((item: string) =>
            item.includes('Roaming'),
          ),
          activated_date: subscription.activated_date,
          membership_end_date: subscription.end_date,
          membership_start_date: subscription.start_date,
          country: subscription.user.country.name,
          amount: invoiceData.sub_total,
          invoice_number: invoiceData.id,
          member: user.email,
          products: priceIds,
        },
      );

      // Update user-level membership status and plan in Segment identify
      await this.analyticsService.identify(user.id, {
        membership_status: SubscriptionStatus.ACTIVE,
        plan: subscription.chargebee.name,
        // Handle all-access downgrade
        all_access: !!subscription.price_ids.find((item: string) =>
          item.includes('Roaming'),
        ),
      });

      await this.prismaService.invoice.upsert({
        where: { chargebee_id: invoiceData.id },
        update: {
          user_id: user.id,
          subscription_id: subscription.chargebee_id,
          price_ids: priceIds,
          sub_total: invoiceData.sub_total,
          masked_card_number: cardData.masked_number,
          currency_code: invoiceData.currency_code,
          date_from: new Date(invoiceData.line_items[0].date_from * 1000),
          date_to: new Date(invoiceData.line_items[0].date_to * 1000),
          paid_date: invoiceData.paid_at
            ? new Date(invoiceData.paid_at * 1000)
            : null,
          status: invoiceData.status,
          description: currentPlan.name,
          tax: invoiceData.tax,
        },
        create: {
          chargebee_id: invoiceData.id,
          user_id: user.id,
          subscription_id: subscription.chargebee_id,
          price_ids: priceIds,
          sub_total: invoiceData.sub_total,
          masked_card_number: cardData.masked_number,
          currency_code: invoiceData.currency_code,
          date_from: new Date(invoiceData.line_items[0].date_from * 1000),
          date_to: new Date(invoiceData.line_items[0].date_to * 1000),
          paid_date: invoiceData.paid_at
            ? new Date(invoiceData.paid_at * 1000)
            : null,
          status: invoiceData.status,
          description: currentPlan.name,
          tax: invoiceData.tax,
        },
      });

      return invoiceData.linked_payments.forEach(async (item: any) => {
        await this.prismaService.transaction.upsert({
          where: { chargebee_id: item.txn_id },
          update: {
            invoice_no: invoiceData.id,
            status: item.txn_status,
            amount_due: item.txn_amount,
            due_date: new Date(invoiceData.due_date * 1000),
            retry_date: new Date(invoiceData.date * 1000),
            next_retry_date: invoiceData.next_retry_at
              ? new Date(invoiceData.next_retry_at * 1000)
              : null,
          },
          create: {
            chargebee_id: item.txn_id,
            invoice_no: invoiceData.id,
            status: item.txn_status,
            amount_due: item.txn_amount,
            due_date: new Date(invoiceData.due_date * 1000),
            retry_date: new Date(invoiceData.date * 1000),
            next_retry_date: invoiceData.next_retry_at
              ? new Date(invoiceData.next_retry_at * 1000)
              : null,
          },
        });
      });
    } catch (error) {
      console.log(error);
      return;
    }
  }

  async subscriptionCancelled(data: any) {
    try {
      const subscriptionData = data.subscription;
      const customerData = data.customer;

      const subscription = await this.prismaService.subscription.update({
        where: { chargebee_id: subscriptionData.id },
        data: {
          status: SubscriptionStatus.CANCELED,
        },
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: true,
        },
      });

      const user = await this.prismaService.user.update({
        where: { chargebee_id: customerData.id },
        data: {
          regular_credits: 0,
        },
      });

      const isRoaming =
        subscription?.price_ids.includes('Roaming-AUD-Monthly') ||
        subscription?.price_ids.includes('Roaming-AUD-Yearly');

      await this.analyticsService.track(
        'SUB_CANCELLED',
        { userId: user.id },
        {
          studio_id: subscription.studio_id,
          studio: subscription.studio.name,
          plan: subscription.chargebee.name,
          plan_cadence: subscription.billing_period,
          all_access: isRoaming,
          cancel_date: new Date(),
          membership_end_date: subscription.end_date,
          membership_start_date: subscription.start_date,
          country: subscription.user.country.name,
        },
      );

      // Update user-level membership status in Segment identify
      await this.analyticsService.identify(user.id, {
        membership_status: SubscriptionStatus.CANCELED,
      });

      return;
    } catch (error) {
      console.log(error);
      return;
    }
  }

  async paymentFailed(data: any) {
    const subscriptionData = data.subscription;
    const customerData = data.customer;
    const invoiceData = data.invoice;
    const cardData = data.card;

    const subscription: any = await this.prismaService.subscription.findUnique({
      where: { chargebee_id: subscriptionData.id },
      include: {
        user: true,
        scheduled_changes: true,
      },
    });

    if (!subscription) return;

    // Save Invoice
    await this.invoiceService.createOrUpdate(
      invoiceData,
      customerData,
      subscription,
      cardData,
    );

    // Save transaction
    invoiceData.linked_payments.forEach(async (item: any) => {
      await this.invoiceService.createOrUpdateTransaction(invoiceData, item);
    });

    // Update Kisi access
    await this.kisiService.updateUserAccess(subscription.user.kisi_id, false);

    // Make segment calls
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
  }

  async paymentSucceeded(data: any) {
    const subscriptionData = data.subscription;
    const customerData = data.customer;
    const invoiceData = data.invoice;
    const cardData = data.card;

    const subscription: any = await this.prismaService.subscription.findUnique({
      where: { chargebee_id: subscriptionData.id },
      include: {
        user: true,
        scheduled_changes: true,
      },
    });

    if (!subscription) return;

    // Save Invoice
    await this.invoiceService.createOrUpdate(
      invoiceData,
      customerData,
      subscription,
      cardData,
    );

    // Save transaction
    invoiceData.linked_payments.forEach(async (item: any) => {
      await this.invoiceService.createOrUpdateTransaction(invoiceData, item);
    });

    // Update Kisi access
    await this.kisiService.updateUserAccess(subscription.user.kisi_id, true);

    // Make segment calls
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
  }

  async recordKisiActivity(data: any) {
    // SAMPLE WEBHOOK EVENT:
    // {
    //   uuid: '2eb2f53f-9e05-41a5-850b-3e0e9c5ec922',
    //   id: 1878071577,
    //   type: 'lock.unlock',
    //   actor_type: 'User',
    //   actor_id: 72684162,
    //   actor_name: 'patrick.omalley@prontopilates.com',
    //   actor_email: 'patrick.omalley@prontopilates.com',
    //   action: 'unlocked',
    //   object_type: 'Lock',
    //   object_id: 40331,
    //   object_name: 'Front Door Sandbox',
    //   organization_id: 7873,
    //   place_id: 19760,
    //   success: false,
    //   error_code: 'fac003',
    //   error_message: 'patrick.omalley@prontopilates.com (patrick.omalley@prontopilates.com) failed to unlock lock Front Door Sandbox because the Kisi controller was unavailable.',
    //   code: 'fac003',
    //   message: 'patrick.omalley@prontopilates.com (patrick.omalley@prontopilates.com) failed to unlock lock Front Door Sandbox because the Kisi controller was unavailable.',
    //   created_at: '2024-05-29T04:53:25Z',
    //   references: []
    // }
    const user = (await this.userService.findUserByEmail(
      data.actor_email,
    )) as any;
    if (!user) throw new Error('No user found');

    const existingEvent = await this.activityService.findByEventId(data.uuid);
    if (existingEvent) throw new Error('Event already exists');

    const kisiGroup = await this.kisiService.getPlaceGroup(data.place_id);
    const studio = await this.studioService.findByKisiGroupId(
      String(kisiGroup.id),
    );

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
    const bookingsForDay = await this.bookingService.findByDay(
      user.id,
      data.created_at,
    );

    // Filter by class time window
    // start_time - 60mins < now < end_time
    const filteredBookings = bookingsForDay.filter((booking) => {
      // booking.date is already at class start_time
      const booking_end_time = addMinutes(booking.date, 45);

      return (
        booking.studio_id === studio.id &&
        isBefore(subMinutes(booking.date, 60), data.created_at) &&
        isBefore(data.created_at, booking_end_time)
      );
    });

    // Take the first booking that matches
    // Update booking activity to reflect attendance
    if (filteredBookings.length) {
      const booking = filteredBookings[0];
      // Only update successful unlock events
      if (activity.type === 'lock.unlock.success') {
        // Update booking activity to booked and attended
        const bookingActivity = booking.activity.find(
          (item) => item.type === 'booking.created',
        );

        await this.activityService.update(bookingActivity.id, {
          ...activity,
          event_name: ActivityTypes['booking.attended'],
          type: 'booking.attended',
        });
      } else {
        // Create new activity with unlock failed event
        activity.booking_id = booking.id;
        await this.activityService.create(activity);
      }
    } else {
      // Create new activity, without booking
      await this.activityService.create(activity);
    }

    // Make segment calls
    const { metrics } = await kisiCommonMetrics(user.email);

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

    await this.analyticsService.track(
      eventName,
      { userId: user.id },
      {
        ...metrics,
        ...properties,
      },
    );
  }
}

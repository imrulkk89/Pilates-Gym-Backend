import { Injectable } from '@nestjs/common';
import { addMonths, subMinutes, isSameDay } from 'date-fns';
import * as Sentry from '@sentry/nestjs';
import { PrismaService } from 'src/prisma/prisma.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { ActivityType } from 'src/activity/types/activityTypes';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { ScheduledJobType } from '@prisma/client';

@Injectable()
@Processor('crons')
export class TaskService extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly invoiceService: InvoiceService,
  ) {
    super();
  }

  async process(job: Job<any, any, string>): Promise<any> {
    switch (job.name) {
      case ScheduledJobType.BOOKING_NO_SHOW: {
        return await this.checkNoShowFee(job.data);
      }
      case ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW: {
        return await this.renewYearlySubsCredit(job.data);
      }
    }
  }

  async renewYearlySubsCredit(data: any): Promise<Date> {
    let nextScheduleDate: Date = subMinutes(new Date(), 10); //default value to stop the scheduler

    const subscription: any = await this.prisma.subscription.findUnique({
      where: {
        id: data.subscription_id,
      },
    });

    //If no subscription found, stop the scheduler by setting it back in time.
    if (!subscription) return nextScheduleDate;

    if (subscription.billing_period === 'year') {
      const nextRenewStartDate: Date = subscription.credit_end_date;
      const nextRenewEndDate: Date = addMonths(nextRenewStartDate, 1);

      /* On renewal, our webhook function will update credit_end_date
        so we need to set scheduler after a month of subscription renewal date */
      if (isSameDay(nextRenewEndDate, subscription.next_billing_date)) {
        nextScheduleDate = addMonths(subscription.next_billing_date, 1);
      } else {
        nextScheduleDate = nextRenewEndDate;
      }

      await this.prisma.subscription.update({
        where: { id: subscription.id },
        data: {
          credit_start_date: nextRenewStartDate,
          credit_end_date: nextRenewEndDate,
        },
      });

      return nextScheduleDate;
    }

    return nextScheduleDate;
  }

  async checkNoShowFee(data: any): Promise<any> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: data.booking_id },
      include: {
        activity: true,
        user: true,
        studio: { include: { booking_settings: true } },
      },
    });

    // If booking cancelled for any reason, do not charge no show fee
    if (booking.deleted_at) {
      Sentry.captureEvent({
        level: 'info',
        transaction: 'No Show Fee Task',
        message: 'No Show Fee Skipped - Deleted Booking',
        extra: {
          booking_id: booking.id,
          user_id: booking.user_id,
          studio_id: booking.studio_id,
          class_id: booking.class_id,
          is_deleted: booking.deleted_at,
          is_waitlist: booking.is_waitlist,
          is_no_show_charged:
            booking.studio.booking_settings.is_no_show_charged,
          activity_count: booking.activity.length,
          activity_types: booking.activity?.map((a) => a.type)?.join(', '),
        },
      });
      return;
    }

    // Safeguard against waitlist bookings being charged
    if (booking.is_waitlist) {
      Sentry.captureEvent({
        level: 'info',
        transaction: 'No Show Fee Task',
        message: 'No Show Fee Skipped - Waitlist Booking',
        extra: {
          booking_id: booking.id,
          user_id: booking.user_id,
          studio_id: booking.studio_id,
          class_id: booking.class_id,
          is_deleted: booking.deleted_at,
          is_waitlist: booking.is_waitlist,
          is_no_show_charged:
            booking.studio.booking_settings.is_no_show_charged,
          activity_count: booking.activity.length,
          activity_types: booking.activity?.map((a) => a.type)?.join(', '),
        },
      });
      return;
    }

    // If studio does not charge no show fee, do not charge
    if (!booking.studio.booking_settings.is_no_show_charged) {
      Sentry.captureEvent({
        level: 'info',
        transaction: 'No Show Fee Task',
        message: 'No Show Fee Skipped - Studio setting',
        extra: {
          booking_id: booking.id,
          user_id: booking.user_id,
          studio_id: booking.studio_id,
          class_id: booking.class_id,
          is_deleted: booking.deleted_at,
          is_waitlist: booking.is_waitlist,
          is_no_show_charged:
            booking.studio.booking_settings.is_no_show_charged,
          activity_count: booking.activity.length,
          activity_types: booking.activity?.map((a) => a.type)?.join(', '),
        },
      });
      return;
    }

    const attendedActivity = booking.activity.find(
      (a) => a.type === ActivityType.BOOKING_ATTENDED,
    );

    // Early return if member has attended the booking
    if (attendedActivity) {
      console.log('Class attended. Skipping No show fee.');
      Sentry.captureEvent({
        level: 'info',
        transaction: 'No Show Fee Task',
        message: 'No Show Fee Skipped - Class Attended',
        extra: {
          booking_id: booking.id,
          user_id: booking.user_id,
          studio_id: booking.studio_id,
          class_id: booking.class_id,
          is_deleted: booking.deleted_at,
          is_waitlist: booking.is_waitlist,
          is_no_show_charged:
            booking.studio.booking_settings.is_no_show_charged,
          activity_count: booking.activity.length,
          activity_types: booking.activity?.map((a) => a.type)?.join(', '),
          attended_activity: attendedActivity?.id,
          attended_type: attendedActivity?.type,
          attended_booking_id: attendedActivity?.booking_id,
          attended_created_at: attendedActivity?.created_at,
          attended_updated_at: attendedActivity?.updated_at,
          attended_status: attendedActivity?.status,
        },
      });
      return;
    }

    Sentry.captureEvent({
      level: 'info',
      transaction: 'No Show Fee Task',
      message: 'No Show Fee Charged',
      extra: {
        booking_id: booking.id,
        user_id: booking.user_id,
        studio_id: booking.studio_id,
        class_id: booking.class_id,
        is_deleted: booking.deleted_at,
        is_waitlist: booking.is_waitlist,
        is_no_show_charged: booking.studio.booking_settings.is_no_show_charged,
        activity_count: booking.activity.length,
        activity_types: booking.activity?.map((a) => a.type)?.join(', '),
        attended_activity: attendedActivity?.id,
        attended_type: attendedActivity?.type,
        attended_booking_id: attendedActivity?.booking_id,
        attended_created_at: attendedActivity?.created_at,
        attended_updated_at: attendedActivity?.updated_at,
        attended_status: attendedActivity?.status,
      },
    });

    // If not, charge no show fee + save invoice
    try {
      // * Temporarily disable no show fee for testing
      // Invoice is always returned for this chargebee endpoint
      // const { invoice } = await this.chargebeeService.createNoShowCharge(
      //   booking.user.chargebee_id,
      // );
      // await this.invoiceService.createOrUpdate(invoice);
      // // Save transaction
      // for (const transaction of invoice.linked_payments) {
      //   await this.invoiceService.createOrUpdateTransaction(
      //     invoice,
      //     transaction,
      //     {
      //       isAutomatic: true,
      //       transactionType: 'charge',
      //     },
      //   );
      // }
    } catch (e) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('No Show Fee Task');
        scope.setExtras({ booking_id: booking?.id, user_id: booking?.user_id });
        Sentry.captureException(e);
      });

      // Depending on how we handle these crons, we may want to throw this instead
      return;
    }
  }
}

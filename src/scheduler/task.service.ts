import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Inject, forwardRef } from '@nestjs/common';
import { ScheduledJobType } from '@prisma/client';
import * as Sentry from '@sentry/nestjs';
import { Job } from 'bullmq';
import { addMonths, format, isSameDay, subMinutes } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { ActivityType } from 'src/activity/types/activityTypes';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PRICE_ID } from 'src/chargebee/types';
import { HelperService } from 'src/helpers/helper.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { StudioService } from 'src/studio/studio.service';

export interface PostClassCelebrationJobData {
  booking_id: string;
  user_id: string;
  studio_id: string;
  class_type_id: string;
  class_template_id: string;
  start_time: string;
  class_end_date: Date;
}

@Injectable()
@Processor('crons')
export class TaskService extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chargebeeService: ChargebeeService,
    private readonly invoiceService: InvoiceService,
    @Inject(forwardRef(() => HelperService))
    private readonly helperService: HelperService,
    private readonly studioService: StudioService,
    @Inject(forwardRef(() => NotificationsService))
    private readonly notificationsService: NotificationsService,
  ) {
    super();
  }

  async process(job: Job): Promise<Date | void> {
    switch (job.name) {
      case ScheduledJobType.BOOKING_NO_SHOW: {
        return await this.checkNoShowFee(job.data);
      }
      case ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW: {
        return await this.renewYearlySubsCredit(job.data);
      }
      case ScheduledJobType.POST_CLASS_CELEBRATION: {
        return await this.sendPostClassCelebration(job.data);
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
    if (booking.deleted_at) return;

    // Safeguard against waitlist bookings being charged
    if (booking.is_waitlist) return;

    // If studio does not charge no show fee, do not charge
    if (!booking.studio.booking_settings.is_no_show_charged) return;

    const attendedActivity = booking.activity.find(
      (a) => a.type === ActivityType.BOOKING_ATTENDED,
    );

    // Early return if member has attended the booking
    if (attendedActivity) {
      console.log('Class attended. Skipping No show fee.');
      return;
    }

    // If not, charge no show fee + save invoice
    try {
      //Find no show fee chargebee price id
      const [noShowFeePriceId, studioShippingAddress] = await Promise.all([
        this.helperService.getPriceIdFromUserPlanSet(
          booking.user_id,
          PRICE_ID.NO_SHOW_FEE,
        ),
        this.studioService.getStudioShippingAddressById(booking.studio_id),
      ]);

      // Invoice is always returned for this chargebee endpoint
      const { invoice } = await this.chargebeeService.createCharge(
        booking.user.chargebee_id,
        noShowFeePriceId,
        { shippingAddress: studioShippingAddress },
      );

      await this.invoiceService.createOrUpdate(invoice);

      // Save transaction
      for (const transaction of invoice.linked_payments) {
        await this.invoiceService.createOrUpdateTransaction(
          invoice,
          transaction,
          {
            isAutomatic: true,
            transactionType: 'charge',
          },
        );
      }
    } catch (e) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('No Show Fee Task');
        scope.setExtras({ booking_id: booking?.id });
        Sentry.captureException(e);
      });

      // Depending on how we handle these crons, we may want to throw this instead
      return;
    }
  }

  async sendPostClassCelebration(data: PostClassCelebrationJobData): Promise<void> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: data.booking_id },
      include: {
        activity: true,
        class: {
          include: {
            class_type: true,
            class_template: true,
          },
        },
        studio: true,
      },
    });

    if (!booking) return;
    if (booking.deleted_at) return;

    const attendedActivity = booking.activity.find(
      (a) => a.type === ActivityType.BOOKING_ATTENDED,
    );
    if (!attendedActivity) return;

    const classType = booking.class?.class_type;
    const classTemplate = booking.class?.class_template;
    const className = classType?.name ?? 'Class';
    const startTime = booking.class?.start_time ?? '';
    const classDate = booking.class?.start_date ?? booking.date;

    const timezone = booking.studio.timezone;
    const zonedClassDate = toZonedTime(classDate, timezone);
    const formattedDate = format(zonedClassDate, 'iiii do MMMM');
    const formattedTime = format(zonedClassDate, 'p');

    await this.notificationsService.create({
      user_id: booking.user_id,
      title: 'Great work, keep going!',
      description: `Hope you enjoyed your ${className} class today!\nLet's book you into the next one!`,
      meta_data: {
        type: 'post_class_celebration',
        studio_id: booking.studio_id,
        class_type_id: classType?.id,
        start_time: startTime,
        week_day: classTemplate?.week_day,
        class_name: className,
        class_date: classDate,
        class_date_display: formattedDate,
        class_time_display: formattedTime,
        booking_id: booking.id,
      },
    });
  }
}

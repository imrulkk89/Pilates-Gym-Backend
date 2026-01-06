import { Injectable } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { User, PauseType, Coupon, ScheduledJobType } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SchedulerService } from 'src/scheduler/scheduler.service';

@Injectable()
export class PauseRepository {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly schedulerService: SchedulerService,
  ) {}

  async updateSubscription(
    chargebeeSubscription: Partial<ChargebeeSubscription>,
    pauseType?: PauseType,
    creditEndDate?: Date,
  ): Promise<SubscriptionDetails> {
    const updatedSubscription = await this.prismaService.subscription.update({
      where: { chargebee_id: chargebeeSubscription.id },
      data: {
        pause_date: chargebeeSubscription?.pause_date
          ? new Date(chargebeeSubscription.pause_date * 1000)
          : null,
        resume_date: chargebeeSubscription?.resume_date
          ? new Date(chargebeeSubscription.resume_date * 1000)
          : null,
        end_date: chargebeeSubscription?.current_term_end
          ? new Date(chargebeeSubscription.current_term_end * 1000)
          : undefined,
        next_billing_date: chargebeeSubscription?.next_billing_at
          ? new Date(chargebeeSubscription.next_billing_at * 1000)
          : undefined,
        credit_end_date: creditEndDate ?? undefined, // This will skip updating if undefined
        pause_type: pauseType ?? null,
        status: chargebeeSubscription?.status ?? undefined,
      },
      include: {
        studio: true,
        user: { include: { country: { include: { door_access_provider: true } } } },
        chargebee: { include: { item_details: true } },
        coupon_details: true,
        scheduled_changes: {
          include: {
            chargebee_item: true,
            chargebee_price: true,
          },
        },
      },
    });

    if (updatedSubscription.billing_period === 'year') {
      await this.setAnnualSubscriptionCreditDateCron(updatedSubscription);
    }

    return updatedSubscription;
  }

  async setAnnualSubscriptionCreditDateCron(
    subscription: SubscriptionDetails,
  ): Promise<void> {
    try {
      if (subscription.billing_period !== 'year') {
        throw new Error(
          `Subscription is not an annual plan: ${subscription.id}`,
        );
      }

      const scheduledJob = await this.prismaService.scheduledJob.findFirst({
        where: {
          meta_data: {
            path: ['subscription_id'],
            equals: subscription.id,
          },
          job_type: ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
        },
      });

      if (!scheduledJob) {
        throw new Error(
          `Scheduled job not found for subscription ID: ${subscription.id}`,
        );
      }

      await this.schedulerService.createOrUpdateSchedule(
        subscription.credit_end_date, // execute_at
        ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW, // job_type
        true, // persist
        { subscription_id: subscription.id }, // meta_data
        scheduledJob.id, // schedule_id
      );
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Pause: Annual Plan Cron update')
        .captureException(error);
    }
  }

  async getUserDetails(userId: string): Promise<User> {
    return await this.prismaService.user.findUnique({ where: { id: userId } });
  }

  async getMemberKisiId(userId: string): Promise<number> {
    const user: User = await this.getUserDetails(userId);
    return user.kisi_id;
  }

  async getCouponInfo(coupon: string): Promise<Coupon> {
    return await this.prismaService.coupon.findUnique({
      where: { chargebee_id: coupon },
    });
  }
}

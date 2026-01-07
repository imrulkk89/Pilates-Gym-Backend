import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { ScheduledJobType } from '@prisma/client';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { SubscriptionWithPlanSet, TimeMachineStatus } from 'src/common/types';
import { PrismaService } from 'src/prisma/prisma.service';
import { SchedulerService } from 'src/scheduler/scheduler.service';

@Injectable()
export class HelperService {
  private static isTimeMachineEnabled: boolean = false;
  private isProd: boolean = true;

  constructor(
    private readonly chargebeeService: ChargebeeService,
    private readonly configService: ConfigService,
    private readonly prismaService: PrismaService,
    private readonly schedulerService: SchedulerService,
  ) {
    this.init();
  }

  private async init(): Promise<void> {
    this.isProd =
      (await this.configService.get('CURRENT_ENV', 'production')) ===
      'production';

    this.checkTimeMachine();
  }

  async checkTimeMachine(): Promise<void> {
    const { time_machine: timeMachine } =
      await this.chargebeeService.getCurrentTimeMachine();

    if (timeMachine.time_travel_status !== TimeMachineStatus.NOT_ENABLED) {
      HelperService.isTimeMachineEnabled = true;
    }
  }

  public async getCurrentDate() {
    if (this.isProd || !HelperService.isTimeMachineEnabled) return new Date();

    const { time_machine: timeMachine } =
      await this.chargebeeService.getCurrentTimeMachine();

    if (timeMachine.time_travel_status === TimeMachineStatus.SUCCEEDED) {
      const timeMachineTime = timeMachine.destination_time * 1000;

      return new Date(timeMachineTime);
    }

    return new Date();
  }

  public toTitleCase = (word: string) => {
    return word.charAt(0).toUpperCase() + word.substring(1).toLowerCase();
  };

  /**
   * Gets the price ID associated with a user's plan set item.
   * @param userId The ID of the user to get the price ID for.
   * @param itemStr itemStr The item string of the plan set price to get the ID for (e.g.: `Casual-Plan`, `Lifestyle-Plan`).
   * @param periodUnit The period unit of the plan set price to get the ID for, if specified (e.g.: 'month', 'year').
   * Without this parameter, both monthly and yearly prices will be returned for the non-single items (e.g. Casual-Plan, Enthusiast-Plan etc.).
   * @returns The price ID associated with the user's plan set item.
   * @throws {Error} If no plan set is found for the user or no matching price ID exists.
   */
  @CatchWithSentry('HelperService.getPriceIdFromUserPlanSet', {
    rethrowStatusCode: HttpStatus.BAD_REQUEST,
    rethrowMessage: 'Failed to get price id for the item',
    rethrowError: true,
  })
  public async getPriceIdFromUserPlanSet(
    userId: string,
    itemStr: string,
    periodUnit?: string,
  ): Promise<string> {
    const subscription: SubscriptionWithPlanSet =
      await this.prismaService.subscription.findUnique({
        where: { user_id: userId },
        select: {
          studio: {
            select: {
              plan_set: {
                select: {
                  plan_set_prices: {
                    where: {
                      price: {
                        item: itemStr,
                        ...(periodUnit && { period_unit: periodUnit }),
                      },
                    },
                    select: {
                      price: {
                        select: {
                          price_id: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

    if (!subscription?.studio?.plan_set) {
      throw new Error(`No plan set found for user '${userId}'.`);
    }

    const planSetPrices = subscription.studio.plan_set.plan_set_prices;

    if (!planSetPrices || planSetPrices.length === 0) {
      throw new Error(`No price ID found for item '${itemStr}' for this user.`);
    }

    if (!periodUnit && planSetPrices.length > 1) {
      throw new Error(
        `Multiple price IDs found for item '${itemStr}'. Please specify 'periodUnit' (e.g., 'month' | 'year').`,
      );
    }

    return planSetPrices[0].price.price_id;
  }

  /**
   * Updates the annual subscription cron job with a new credit end date.
   * This is used when a subscription's timezone changes and the credit_end_date needs to be adjusted.
   *
   * @param subscriptionId - The ID of the subscription
   * @param newCreditEndDate - The new credit end date (UTC) to set for the cron job
   */
  async updateAnnualSubscriptionCronJob(
    subscriptionId: string,
    newCreditEndDate: Date,
  ): Promise<void> {
    try {
      const scheduledJob = await this.prismaService.scheduledJob.findFirst({
        where: {
          meta_data: {
            path: ['subscription_id'],
            equals: subscriptionId,
          },
          job_type: ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
        },
      });

      if (scheduledJob) {
        await this.schedulerService.createOrUpdateSchedule(
          newCreditEndDate,
          ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
          true,
          { subscription_id: subscriptionId },
          scheduledJob.id,
        );
      }
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Annual Cron Job Update Error');
        Sentry.captureException(error);
      });
      // Don't throw - allow subscription update to proceed even if cron update fails
    }
  }
}

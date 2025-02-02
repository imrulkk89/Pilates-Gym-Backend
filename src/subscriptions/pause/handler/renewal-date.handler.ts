import { Injectable } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { addDays, differenceInDays, getUnixTime, startOfDay } from 'date-fns';
import { Result } from 'chargebee-typescript/lib/result';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { exponentialBackoff } from 'src/helpers/exp-backoff';
import { toZonedTime } from 'date-fns-tz';

export type PrevContext = {
  prevChargebeeState: Partial<ChargebeeSubscription>;
};

@Injectable()
export class RenewalDateHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(readonly chargebeeService: ChargebeeService) {
    super();
  }

  protected async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, chargebeeSubscription, subscriptionDetails } = context;

    const studioTimezone = subscriptionDetails.studio.timezone;

    const nextBillingDate: number = await this.calculateNextBillingDate(
      pauseInfo,
      chargebeeSubscription,
      studioTimezone,
    );

    try {
      const result: Result = await exponentialBackoff(() =>
        this.chargebeeService.updateNextBillingDate(
          chargebeeSubscription.id,
          nextBillingDate,
        ),
      );

      if (!result?.subscription) {
        throw new Error('Failed to update next billing date in chargebee.');
      }

      context.chargebeeSubscription = result.subscription;

      return context;
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Update Next Billing Date error')
        .captureException(error);
      throw error;
    }
  }

  cloneContext(context: PauseContext): PrevContext {
    return {
      prevChargebeeState: context.chargebeeSubscription,
    };
  }

  async rollback({ prevChargebeeState }: PrevContext): Promise<void> {
    await this.chargebeeService.updateNextBillingDate(
      prevChargebeeState.id,
      prevChargebeeState.next_billing_at,
    );
  }

  protected async calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: ChargebeeSubscription,
    studioTimezone: string,
  ): Promise<number> {
    const totalPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(toZonedTime(pauseInfo.pause_date, studioTimezone)),
    );

    const currentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );
    const newRenewalDate: Date = addDays(currentRenewalDate, totalPauseDays);

    return getUnixTime(newRenewalDate);
  }
}

import { Injectable } from '@nestjs/common';
import { addDays, differenceInDays, getUnixTime } from 'date-fns';
import { Result } from 'chargebee-typescript/lib/result';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { exponentialBackoff } from 'src/helpers/exp-backoff';
import { PauseType } from 'src/subscriptions/types/pauseType';

type PrevContext = {
  prevChargebeeState: ChargebeeSubscription;
};

@Injectable()
export class RenewalDateHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  //Overload method signature
  protected calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: ChargebeeSubscription,
  ): number;

  protected calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: ChargebeeSubscription,
    studioTimezone: string,
  ): number;

  // Implementation of the method must follow the overloads directly
  protected calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: ChargebeeSubscription,
    studioTimezone?: string,
  ): number {
    // eslint-disable-next-line: studioTimezone is intentionally unused here.
    studioTimezone;

    const totalPauseDays: number = differenceInDays(
      pauseInfo.resume_date,
      pauseInfo.pause_date,
    );

    const currentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );
    const newRenewalDate: Date = addDays(currentRenewalDate, totalPauseDays);

    return getUnixTime(newRenewalDate);
  }

  constructor(private readonly chargebeeService: ChargebeeService) {
    super();
  }

  protected async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, chargebeeSubscription, subscriptionDetails } = context;

    if (pauseInfo.pause_type === PauseType.SCHEDULED) return context;

    const studioTimezone = subscriptionDetails.studio.timezone;

    const nextBillingDate: number = this.calculateNextBillingDate(
      pauseInfo,
      chargebeeSubscription,
      studioTimezone,
    );

    const { subscription: updatedChargebeeSubscription }: Result =
      await exponentialBackoff(() =>
        this.chargebeeService.updateNextBillingDate(
          chargebeeSubscription.id,
          nextBillingDate,
        ),
      );

    context.chargebeeSubscription = updatedChargebeeSubscription;

    return context;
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
}

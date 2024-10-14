import { Injectable } from '@nestjs/common';
import { addDays, differenceInDays, getUnixTime } from 'date-fns';
import { Result } from 'chargebee-typescript/lib/result';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { exponentialBackoff } from 'src/helpers/exp-backoff';

type PrevContext = {
  prevChargebeeState: ChargebeeSubscription;
};

@Injectable()
export class RenewalDateHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(private readonly chargebeeService: ChargebeeService) {
    super();
  }
  protected async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, chargebeeSubscription } = context;

    const nextBillingDate: number = this.calculateNextBillingDate(
      pauseInfo,
      chargebeeSubscription,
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

  async rollback(prevContext: PrevContext): Promise<void> {
    const { prevChargebeeState } = prevContext;
    await this.chargebeeService.updateNextBillingDate(
      prevChargebeeState.id,
      prevChargebeeState.next_billing_at,
    );
  }

  protected calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: ChargebeeSubscription,
  ): number {
    let pauseDate: Date = new Date();
    if (pauseInfo.pause_type === PauseType.SCHEDULED)
      pauseDate = new Date(pauseInfo.pause_date);

    const resumeDate: Date = new Date(pauseInfo.resume_date);
    const totalPauseDays: number = differenceInDays(resumeDate, pauseDate);

    const currentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );
    const newRenewalDate: Date = addDays(currentRenewalDate, totalPauseDays);

    return getUnixTime(newRenewalDate);
  }
}

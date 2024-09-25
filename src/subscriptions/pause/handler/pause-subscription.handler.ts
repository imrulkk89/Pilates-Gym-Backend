import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { getUnixTime } from 'date-fns';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseContext } from './context/pause-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseType } from 'src/subscriptions/types/pauseType';

type PrevContext = {
  prevChargebeeState: ChargebeeSubscription;
};

@Injectable()
export class PauseSubscriptionHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(private readonly chargebeeService: ChargebeeService) {
    super();
  }

  protected async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo } = context;

    switch (pauseInfo.pause_type) {
      case PauseType.INSTANT:
        context = await this.activateInstantPause(context);
        break;
      case PauseType.SCHEDULED:
        console.log();
        break;
      default:
        throw new HttpException(
          'Pause Type did not match',
          HttpStatus.BAD_REQUEST,
        );
    }
    return context;
  }

  cloneContext(context: PauseContext): PrevContext {
    return {
      prevChargebeeState: context.chargebeeSubscription,
    };
  }

  async rollback(context: PrevContext): Promise<void> {
    const { prevChargebeeState } = context;
    if (prevChargebeeState.status === SubscriptionStatus.ACTIVE) {
      await this.chargebeeService.reactivatePausedSubs(prevChargebeeState.id);
    }
  }

  protected async activateInstantPause(
    context: PauseContext,
  ): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails } = context;
    const subscriptionResumeAt: number = getUnixTime(
      new Date(pauseInfo.resume_date),
    );

    context.chargebeeSubscription =
      await this.chargebeeService.pauseSubscriptionInstantly(
        subscriptionDetails.chargebee_id,
        subscriptionResumeAt,
      );

    return context;
  }
}

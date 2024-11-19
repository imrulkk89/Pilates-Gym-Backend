import { Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseContext } from './context/pause-context';
import { exponentialBackoff } from 'src/helpers/exp-backoff';

type PrevContext = {
  prevChargebeeState: ChargebeeSubscription;
};

@Injectable()
export class UnpauseSubscriptionHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(private readonly chargebeeService: ChargebeeService) {
    super();
  }

  protected async execute(context: PauseContext): Promise<PauseContext> {
    const { subscriptionDetails } = context;
    context.chargebeeSubscription = await this.resumeSubscription(
      subscriptionDetails.chargebee_id,
    );
    return context;
  }

  cloneContext(context: PauseContext): PrevContext {
    return {
      prevChargebeeState: context.chargebeeSubscription,
    };
  }

  async rollback(context: PrevContext): Promise<void> {
    console.log('method not implemented yet!', context);
    // const { prevChargebeeState } = context;
    // await this.chargebeeService.
  }

  protected async resumeSubscription(
    chargebeeId: string,
  ): Promise<ChargebeeSubscription> {
    return await exponentialBackoff(() =>
      this.chargebeeService.reactivatePausedSubs(chargebeeId),
    );
  }
}

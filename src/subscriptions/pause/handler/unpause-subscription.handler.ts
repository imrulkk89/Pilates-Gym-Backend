import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseContext } from './context/pause-context';
import { exponentialBackoff } from 'src/helpers/exp-backoff';

type PrevContext = {
  prevChargebeeState: ChargebeeSubscription;
};

export class UnpauseSubscriptionHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(private readonly chargebeeService: ChargebeeService) {
    super();
  }

  protected async execute(context: PauseContext): Promise<PauseContext> {
    const { subscriptionDetails } = context;
    await this.resumeSubscription(subscriptionDetails.chargebee_id);
    return context;
  }

  cloneContext(context: PauseContext): PrevContext {
    return {
      prevChargebeeState: context.chargebeeSubscription,
    };
  }

  async rollback(context: PrevContext): Promise<void> {
    console.log(context);
    // const { prevChargebeeState } = context;
    // await this.chargebeeService.
  }

  protected async resumeSubscription(chargebeeId: string): Promise<void> {
    await exponentialBackoff(() =>
      this.chargebeeService.reactivateCanceledSubs(chargebeeId),
    );
  }
}

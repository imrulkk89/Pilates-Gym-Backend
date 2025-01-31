import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseContext } from './context/pause-context';
import { exponentialBackoff } from 'src/helpers/exp-backoff';
import { PauseType } from 'src/subscriptions/types/pauseType';

export type PrevContext = {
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
    return await this.unpauseSubscription(context);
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

  protected async unpauseSubscription(
    context: PauseContext,
  ): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails, chargebeeSubscription } = context;

    let chargebeeSub = chargebeeSubscription;

    if (!subscriptionDetails?.chargebee_id) {
      throw new Error('Chargebee ID not found');
    }

    try {
      switch (pauseInfo.pause_type) {
        case PauseType.INSTANT:
          chargebeeSub = await this.resumeSubscription(
            subscriptionDetails.chargebee_id,
          );
          break;
        case PauseType.SCHEDULED:
          chargebeeSub = await this.removeScheduledPause(
            subscriptionDetails.chargebee_id,
          );
          break;
        default:
          throw new HttpException(
            'Pause Type did not match',
            HttpStatus.BAD_REQUEST,
          );
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new Error('Chargebee API error. Failed to unpause subscription');
    }

    return { ...context, chargebeeSubscription: chargebeeSub };
  }

  protected async resumeSubscription(
    chargebeeId: string,
  ): Promise<ChargebeeSubscription> {
    return await exponentialBackoff(() =>
      this.chargebeeService.reactivatePausedSubs(chargebeeId, {
        headers: {
          'chargebee-event-webhook': 'all-disabled',
        },
      }),
    );
  }

  protected async removeScheduledPause(
    chargebeeId: string,
  ): Promise<ChargebeeSubscription> {
    return await exponentialBackoff(() =>
      this.chargebeeService.removeScheduledPause(chargebeeId),
    );
  }
}

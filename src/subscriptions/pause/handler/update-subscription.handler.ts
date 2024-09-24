import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ChainOfResponsibilityStep } from '@webquarx/design-patterns';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class UpdateSubscriptionHandler extends ChainOfResponsibilityStep {
  constructor(private readonly pauseRepository: PauseRepository) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { chargebeeSubscription } = context;

    if (this.isNotPaused(chargebeeSubscription)) {
      throw new HttpException(
        'subscription did not pause in Chargebee!',
        HttpStatus.EXPECTATION_FAILED,
      );
    }

    context.subscriptionDetails = await this.pauseRepository.updateSubscription(
      context.chargebeeSubscription,
    );

    return await super.execute(context);
  }

  protected isNotPaused(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status !== SubscriptionStatus.PAUSED;
  }
}

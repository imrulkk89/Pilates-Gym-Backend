import { Injectable } from '@nestjs/common';
import { ChainOfResponsibilityStep } from '@webquarx/design-patterns';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { KisiService } from 'src/kisi/kisi.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class RevokeDoorAccessHandler extends ChainOfResponsibilityStep {
  constructor(
    private readonly pauseRepository: PauseRepository,
    private readonly kisiService: KisiService,
  ) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { subscriptionDetails, chargebeeSubscription } = context;
    const memberKisiId: number = await this.pauseRepository.getMemberKisiId(
      subscriptionDetails.user_id,
    );

    if (this.isPaused(chargebeeSubscription))
      await this.kisiService.updateUserAccess(memberKisiId, false);

    return await super.execute(context);
  }

  protected isPaused(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status === SubscriptionStatus.PAUSED;
  }
}

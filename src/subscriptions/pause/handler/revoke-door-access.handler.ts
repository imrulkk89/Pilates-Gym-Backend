import { Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { KisiService } from 'src/kisi/kisi.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseType } from 'src/subscriptions/types/pauseType';

type PrevContext = {
  userId: string;
};

@Injectable()
export class RevokeDoorAccessHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(
    private readonly pauseRepository: PauseRepository,
    private readonly kisiService: KisiService,
  ) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails, chargebeeSubscription } = context;

    if (pauseInfo.pause_type === PauseType.SCHEDULED) return context;

    const memberKisiId: number = await this.pauseRepository.getMemberKisiId(
      subscriptionDetails.user_id,
    );

    if (this.isPaused(chargebeeSubscription))
      await this.kisiService.updateUserAccess(memberKisiId, false);

    return context;
  }

  cloneContext(context: PauseContext): PrevContext {
    return {
      userId: context.subscriptionDetails.user_id,
    };
  }

  async rollback(context: PrevContext): Promise<void> {
    const { userId } = context;
    const memberKisiId: number =
      await this.pauseRepository.getMemberKisiId(userId);
    await this.kisiService.updateUserAccess(memberKisiId, true);
  }

  protected isPaused(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status === SubscriptionStatus.PAUSED;
  }
}

import { Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { KisiService } from 'src/kisi/kisi.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { withRegionalKisiGuard } from 'src/kisi/helpers/kisi-guard.helper';
import { UserWithCountry } from 'src/users/types';

type PrevContext = {
  userId: string;
  userWithDoorAccessProvider?: UserWithCountry;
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

    if (this.isPaused(chargebeeSubscription)) {
      await withRegionalKisiGuard(subscriptionDetails.user, async () => {
        const memberKisiId: number = await this.pauseRepository.getMemberKisiId(
          subscriptionDetails.user_id,
        );
        await this.kisiService.updateUserAccess(memberKisiId, false);
      });
    }

    return context;
  }

  cloneContext(context: PauseContext): PrevContext {
    return {
      userId: context.subscriptionDetails.user_id,
      userWithDoorAccessProvider: context.subscriptionDetails.user,
    };
  }

  async rollback(context: PrevContext): Promise<void> {
    const { userId, userWithDoorAccessProvider } = context;
    
    // Only restore access if Kisi was the provider
    await withRegionalKisiGuard(userWithDoorAccessProvider, async () => {
      const memberKisiId: number =
        await this.pauseRepository.getMemberKisiId(userId);
      await this.kisiService.updateUserAccess(memberKisiId, true);
    });
  }

  protected isPaused(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status === SubscriptionStatus.PAUSED;
  }
}

import { Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { KisiService } from 'src/kisi/kisi.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { withRegionalKisiGuard } from 'src/kisi/helpers/kisi-guard.helper';
import { UserWithCountry } from 'src/users/types';

type PrevContext = {
  userId: string;
  userWithDoorAccessProvider?: UserWithCountry;
};

@Injectable()
export class AllowDoorAccessHandler extends RollbackChainHandler<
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
    const { subscriptionDetails, chargebeeSubscription } = context;

    if (this.isActive(chargebeeSubscription)) {
      await withRegionalKisiGuard(subscriptionDetails.user, async () => {
        const memberKisiId: number = await this.pauseRepository.getMemberKisiId(
          subscriptionDetails.user_id,
        );
        await this.kisiService.updateUserAccess(memberKisiId, true);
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
    
    // Only revoke if Kisi was the provider
    await withRegionalKisiGuard(userWithDoorAccessProvider, async () => {
      const memberKisiId: number =
        await this.pauseRepository.getMemberKisiId(userId);
      await this.kisiService.updateUserAccess(memberKisiId, false);
    });
  }

  protected isActive(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status === SubscriptionStatus.ACTIVE;
  }
}

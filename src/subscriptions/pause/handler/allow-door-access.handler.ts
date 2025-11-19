import { Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { KisiService } from 'src/kisi/kisi.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { VerkadaService } from 'src/verkada/verkada.service';
import { DoorAccessProviderType } from '@prisma/client';

type PrevContext = {
  userId: string;
};

@Injectable()
export class AllowDoorAccessHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(
    private readonly pauseRepository: PauseRepository,
    private readonly kisiService: KisiService,
    private readonly verkadaService: VerkadaService,
  ) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { subscriptionDetails, chargebeeSubscription } = context;

    if (!this.isActive(chargebeeSubscription)) {
      return context;
    }
    
    const providerName = subscriptionDetails.user.country?.door_access_provider?.name;
    
    if (providerName === DoorAccessProviderType.VERKADA) {
      await this.verkadaService.grantUserDoorAccess(subscriptionDetails.user);
    } else {
      const memberKisiId: number =
        await this.pauseRepository.getMemberKisiId(subscriptionDetails.user_id);
      await this.kisiService.updateUserAccess(memberKisiId, true);
    }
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

    await this.kisiService.updateUserAccess(memberKisiId, false);
  }

  protected isActive(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status === SubscriptionStatus.ACTIVE;
  }
}

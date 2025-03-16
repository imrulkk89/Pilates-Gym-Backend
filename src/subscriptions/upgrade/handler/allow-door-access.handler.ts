import { Inject, Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { KisiService } from 'src/kisi/kisi.service';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { getNewPlanRoaming } from 'src/subscriptions/helpers';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';

@Injectable()
export class AllowDoorAccessHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly kisiService: KisiService,
  ) {
    super();
  }

  @CatchWithSentry('Upgrade - Allow door access error')
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { userSubscription } = context;

    const memberKisiId: number =
      await this.subscriptionRepository.getMemberKisiId(
        userSubscription.user_id,
      );

    if (this.isAllAccessAllowed(userSubscription)) {
      await this.kisiService.assignRoles(memberKisiId, { allAccess: true });
    }

    return context;
  }

  protected isAllAccessAllowed(
    userSubscription: SubscriptionResponseDto,
  ): boolean {
    const scheduledPlan = userSubscription.scheduled_changes.find(
      (change) => change.old_item !== 'Roaming',
    );

    return getNewPlanRoaming(userSubscription, scheduledPlan);
  }
}

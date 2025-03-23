import { Inject, Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { KisiService } from 'src/kisi/kisi.service';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { UpgradeSubscriptionDto } from 'src/subscriptions/dto/upgrade-subscription.dto';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';

@Injectable()
export class AllAccessHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly kisiService: KisiService,
  ) {
    super();
  }

  @CatchWithSentry('Upgrade - Allow door access error')
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { userSubscription, subscriptionUpgradeInfo } = context;

    const memberKisiId: number =
      await this.subscriptionRepository.getMemberKisiId(
        userSubscription.user_id,
      );

    if (this.isAllAccessAllowed(userSubscription, subscriptionUpgradeInfo)) {
      await this.kisiService.assignRoles(memberKisiId, { allAccess: true });
    }

    return context;
  }

  protected isAllAccessAllowed(
    userSubscription: SubscriptionResponseDto,
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
  ): boolean {
    if (subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.SCHEDULED)
      return false;

    if (!userSubscription.all_access) return false;

    if (userSubscription.all_access === 'purchased') return true;

    if (userSubscription.all_access === 'included') return true;
  }
}

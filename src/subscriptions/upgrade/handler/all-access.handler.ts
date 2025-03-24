import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { KisiService } from 'src/kisi/kisi.service';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { UpgradeSubscriptionDto } from 'src/subscriptions/dto/upgrade-subscription.dto';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';

@Injectable()
export class AllAccessHandler extends BaseChainHandler<UpgradeContext> {
  constructor(private readonly kisiService: KisiService) {
    super();
  }

  @CatchWithSentry('Upgrade - Set All-Access error')
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { userSubscription, subscriptionUpgradeInfo } = context;

    const memberKisiId: number = userSubscription.user.kisi_id;

    if (this.isAllAccessAllowed(userSubscription, subscriptionUpgradeInfo)) {
      await this.kisiService.assignRoles(memberKisiId, { allAccess: true });
    }

    return context;
  }

  protected isAllAccessAllowed(
    userSubscription: SubscriptionResponseDto,
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
  ): boolean {
    if (
      !userSubscription.all_access ||
      subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.SCHEDULED
    ) {
      return false;
    }

    return true;
  }
}

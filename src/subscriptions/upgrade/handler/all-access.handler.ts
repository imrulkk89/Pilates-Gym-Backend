import { Injectable } from '@nestjs/common';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { withRegionalKisiGuard } from 'src/kisi/helpers/kisi-guard.helper';
import { KisiService } from 'src/kisi/kisi.service';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeSubscriptionDto } from 'src/subscriptions/dto/upgrade-subscription.dto';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class AllAccessHandler extends BaseChainHandler<UpgradeContext> {
  constructor(private readonly kisiService: KisiService) {
    super();
  }

  @CatchWithSentry('Upgrade - Set All-Access error', { rethrowError: true })
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { userSubscription, subscriptionUpgradeInfo } = context;

    const memberKisiId: number = userSubscription.user.kisi_id;

    const isAllAccessAllowed = this.isAllAccessAllowed(
      userSubscription,
      subscriptionUpgradeInfo,
    );
    const hasAccessChanged = this.hasAccessChanged(
      subscriptionUpgradeInfo,
      isAllAccessAllowed,
    );

    // Early return if no access change is needed
    if (!hasAccessChanged) return context;

    await withRegionalKisiGuard(userSubscription.user, async (countryCode: string) => {
      if (isAllAccessAllowed) {
        await this.kisiService.updateRoles(memberKisiId, countryCode, { allAccess: true });
      } else {
        await this.kisiService.updateRoles(memberKisiId, countryCode, {
          allAccess: false,
          group_id: parseInt(userSubscription.studio.kisi_group_id),
        });
      }
    });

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

  protected hasAccessChanged(
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
    isAllAccessAllowed: boolean,
  ): boolean {
    // If scheduled, then access has not changed yet
    if (subscriptionUpgradeInfo.upgrade_type === PlanUpdateType.SCHEDULED) {
      return false;
    }

    // If instant + all-access is allowed, then we must check if old state did not have all-access
    if (isAllAccessAllowed) {
      return !subscriptionUpgradeInfo.price_ids.some((priceId) =>
        priceId.includes('Roaming'),
      );
    }

    // In all other cases, assume access has changed
    return true;
  }
}

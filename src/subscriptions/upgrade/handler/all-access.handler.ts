import { Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { ChargebeeDetails } from 'src/chargebee/types';

@Injectable()
export class AllAccessHandler extends BaseChainHandler<UpgradeContext> {
  constructor(readonly chargebeeService: ChargebeeService) {
    super();
  }

  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo } = context;
    const priceIds = subscriptionUpgradeInfo.price_ids;

    const chargebeeInfo: ChargebeeDetails[] =
      await this.chargebeeService.findAll();

    const selectedPlan = chargebeeInfo.find(
      (item) =>
        item.price_id === priceIds.find((price) => !price.includes('Roaming')),
    );

    const isRoaming =
      selectedPlan.entitlements.includes('roaming') ||
      priceIds.find((price) => price.includes('Roaming'));

    let allAccessType = null;

    if (isRoaming) {
      if (selectedPlan.entitlements.includes('roaming')) {
        allAccessType = 'included';

        // Remove roaming from priceIds to prevent unnecessary charges
        const priceIndex = priceIds.findIndex((price) =>
          price.includes('Roaming'),
        );
        if (priceIndex > -1) priceIds.splice(priceIndex, 1);
      } else {
        allAccessType = 'purchased';
      }
    }

    context.userSubscription.all_access = allAccessType;
    return context;
  }
}

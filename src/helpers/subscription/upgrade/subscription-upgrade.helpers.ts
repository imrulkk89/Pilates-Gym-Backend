import { Injectable } from '@nestjs/common';
import { ChargebeeDetails } from 'src/chargebee/types';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';

@Injectable()
export class SubscriptionUpgradeHelpers {
  constructor(private readonly chargebeeService: ChargebeeService) {}

  async getSelectedPlan(priceIds: string[]): Promise<ChargebeeDetails> {
    const chargebeeInfo: ChargebeeDetails[] =
      await this.chargebeeService.findAll();

    return chargebeeInfo.find(
      (item) =>
        item.price_id === priceIds.find((price) => !price.includes('Roaming')),
    );
  }

  getAllAccessType(selectedPlan: ChargebeeDetails, priceIds: string[]) {
    const isRoaming =
      selectedPlan.entitlements.includes('roaming') ||
      priceIds.find((price: string | string[]) => price.includes('Roaming'));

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

    return allAccessType;
  }

  getNewPriceIds(chargebeeSubscription: ChargebeeSubscription): string[] {
    const newPriceIds: string[] = [];
    const subscriptionItems = chargebeeSubscription.subscription_items;
    subscriptionItems.forEach((element: any) => {
      newPriceIds.push(element.item_price_id);
    });

    return newPriceIds;
  }
}

import { Injectable } from '@nestjs/common';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { ChargebeeSubscriptionPriceId } from 'src/subscriptions/types/subscription';
import { scheduledChangePlanEmail } from 'src/common/constants/email';

@Injectable()
export class SubscriptionHelper {
  constructor(private readonly chargebeeService: ChargebeeService) {}

  removeRoaming(priceIds: string[]): string[] {
    // Remove roaming from priceIds to prevent unnecessary charges
    const priceIndex = priceIds.findIndex((price) => price.includes('Roaming'));
    if (priceIndex > -1) priceIds.splice(priceIndex, 1);
    return priceIds;
  }

  toChargebeeFormat(priceIds: string[]): ChargebeeSubscriptionPriceId[] {
    return priceIds.map((priceId) => ({
      item_price_id: priceId,
    }));
  }

  async getSelectedPlan(priceIds: string[]): Promise<ChargebeePlanPrice> {
    const chargebeeInfo: ChargebeePlanPrice[] =
      await this.chargebeeService.findAll();

    return chargebeeInfo.find(
      (item) =>
        item.price_id === priceIds.find((price) => !price.includes('Roaming')),
    );
  }

  getAllAccessType(selectedPlan: ChargebeePlanPrice, priceIds: string[]) {
    const isRoaming =
      selectedPlan.entitlements.includes('roaming') ||
      priceIds.find((price: string) => price.includes('Roaming'));

    let allAccessType = null;

    if (isRoaming)
      allAccessType = selectedPlan.entitlements.includes('roaming')
        ? 'included'
        : 'purchased';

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

  getPlanName(item: string): string {
    const planName = {
      'Casual-Plan': 'Casual',
      'Enthusiast-Plan': 'Enthusiast',
      'Lifestyle-Plan': 'Lifestyle',
      'Off-Peak-Plan': 'Off-Peak',
    };

    return planName[item];
  }

  getPlanLabel(item: string): string {
    const planLabel = {
      'Casual-Plan': 'Casual Plan',
      'Enthusiast-Plan': 'Enthusiast Plan',
      'Lifestyle-Plan': 'Lifestyle Plan',
      'Off-Peak-Plan': 'Off-Peak Plan',
    };

    return planLabel[item];
  }

  getUpgradeEmailTemplateMapping(UpgradeEmailType: string): any {
    const mapper = {
      SCHEDULED: scheduledChangePlanEmail,
    };

    return mapper[UpgradeEmailType];
  }
}

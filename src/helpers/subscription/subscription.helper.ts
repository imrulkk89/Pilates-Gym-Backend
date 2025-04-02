import { Inject, Injectable, Scope } from '@nestjs/common';
import { ScheduledSubscriptionChange } from '@prisma/client';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import {
  ChargebeeSubscriptionPriceId,
  SubscriptionItemWithPrice,
} from 'src/subscriptions/types/subscription';
import {
  scheduledChangePlanEmail,
  instantChangePlanEmail,
} from 'src/common/constants/email';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';

//A new instance of SubscriptionHelper will be created every time it is injected into another class.
@Injectable({ scope: Scope.REQUEST })
export class SubscriptionHelper {
  private _planId: string;

  private planLabelMapper = {
    'Casual-Plan': 'Casual Plan',
    'Enthusiast-Plan': 'Enthusiast Plan',
    'Lifestyle-Plan': 'Lifestyle Plan',
    'Off-Peak-Plan': 'Off-Peak Plan',
  };

  private planNameMapper = {
    'Casual-Plan': 'Casual',
    'Enthusiast-Plan': 'Enthusiast',
    'Lifestyle-Plan': 'Lifestyle',
    'Off-Peak-Plan': 'Off-Peak',
  };

  constructor(
    private readonly chargebeeService: ChargebeeService,
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {}

  removeRoaming(priceIds: string[]): string[] {
    // Remove roaming from priceIds to prevent unnecessary charges
    const priceIndex = priceIds.findIndex((price) => price.includes('Roaming'));
    if (priceIndex > -1) priceIds.splice(priceIndex, 1);
    return priceIds;
  }

  checkRoamingRemoveScheduled(
    scheduledChanges: ScheduledSubscriptionChange[],
  ): ScheduledSubscriptionChange | undefined {
    return scheduledChanges.find(
      (change) => change.old_item === 'Roaming' && change.new_item === null,
    );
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

  set planId(chargebeePlanId: string) {
    this._planId = chargebeePlanId;
  }

  get planName(): string {
    if (this._planId) {
      return this.planNameMapper[this._planId];
    }
    return '';
  }

  get planLabel(): string {
    if (this._planId) {
      return this.planLabelMapper[this._planId];
    }
    return '';
  }

  getUpgradeEmailTemplateMapping(UpgradeEmailType: string): any {
    const mapper = {
      SCHEDULED: scheduledChangePlanEmail,
      INSTANT: instantChangePlanEmail,
    };

    return mapper[UpgradeEmailType];
  }

  getPlanCadence(planPriceId: string) {
    if (planPriceId.includes('-Monthly')) return 'Monthly';
    if (planPriceId.includes('-Yearly')) return 'Yearly';
    return 'Unknown';
  }

  async getPlanPriceDetails(planPriceId: string): Promise<ChargebeePlanPrice> {
    const chargebeeInfo: ChargebeePlanPrice[] =
      await this.chargebeeService.findAll();

    return chargebeeInfo.find((item) => item.price_id === planPriceId);
  }

  async getLastPlan(
    susbcriptionId: string,
  ): Promise<SubscriptionItemWithPrice> {
    // Get most recently removed subscription_item
    return await this.subscriptionRepository.getLastPlan(susbcriptionId);
  }
}

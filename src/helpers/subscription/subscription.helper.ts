import { Inject, Injectable, Scope } from '@nestjs/common';
import { ScheduledSubscriptionChange } from '@prisma/client';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import {
  ChargebeeSubscriptionPriceId,
  SubscriptionItemWithPrice,
  PlanUpdateType,
} from 'src/subscriptions/types/subscription';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { planLabelMapper, planNameMapper } from 'src/subscriptions/constants';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';

//A new instance of SubscriptionHelper will be created every time it is injected into another class.
@Injectable({ scope: Scope.REQUEST })
export class SubscriptionHelper {
  private _planId: string;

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
    return scheduledChanges.find((change) => change.old_item === 'Roaming');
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
      return planNameMapper[this._planId];
    }
    return '';
  }

  get planLabel(): string {
    if (this._planId) {
      return planLabelMapper[this._planId];
    }
    return '';
  }

  getUpgradeEmailTemplateMapping(
    UpgradeEmailType: PlanUpdateType,
  ): keyof SocketlabsService {
    const mapper = {
      SCHEDULED: 'sendScheduledPlanChangeEmail',
      INSTANT: 'sendInstantPlanChangeEmail',
      FUTURE: 'sendInstantPlanChangeEmail',
    };

    return mapper[UpgradeEmailType] as keyof SocketlabsService;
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
    subscriptionId: string,
  ): Promise<SubscriptionItemWithPrice> {
    // Get most recently removed subscription_item
    return await this.subscriptionRepository.getLastPlan(subscriptionId);
  }
}

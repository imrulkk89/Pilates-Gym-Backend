import { Injectable } from '@nestjs/common';
import { InstantUpgradeChargebeeHandler } from './instant-upgrade-chargebee.handler';
import { ChargebeeSubscriptionPriceId } from 'src/subscriptions/types/subscription';

@Injectable()
export class InstantAnnualUpgradeChargebeeHandler extends InstantUpgradeChargebeeHandler {
  // all the annual plans includes roaming by default

  protected formatPriceIds(priceIds: string[]): ChargebeeSubscriptionPriceId[] {
    const priceIdsWithoutRoaming =
      this.subscriptionHelper.removeRoaming(priceIds);
    return super.formatPriceIds(priceIdsWithoutRoaming);
  }
}

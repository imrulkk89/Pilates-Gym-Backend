import { Injectable } from '@nestjs/common';
import { ScheduledUpgradeChargebeeHandler } from './scheduled-upgrade-chargebee.handler';
import { ChargebeeSubscriptionPriceId } from 'src/subscriptions/types/subscription';

@Injectable()
export class ScheduledAnnualUpgradeChargebeeHandler extends ScheduledUpgradeChargebeeHandler {
  protected formatPriceIds(priceIds: string[]): ChargebeeSubscriptionPriceId[] {
    const priceIdsWithoutRoaming =
      this.subscriptionHelper.removeRoaming(priceIds);
    return super.formatPriceIds(priceIdsWithoutRoaming);
  }
}

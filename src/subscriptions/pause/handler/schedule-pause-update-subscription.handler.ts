import { Injectable } from '@nestjs/common';
import { UpdateSubscriptionHandler } from './update-subscription.handler';

@Injectable()
export class ScheduledPauseUpdateSubscriptionHandler extends UpdateSubscriptionHandler {
  protected calculateNewCreditEndDate(): undefined {
    return undefined;
  }

  protected async calculateNewCouponEndDate(): Promise<Date | undefined> {
    return Promise.resolve(undefined);
  }
}

import { Injectable } from '@nestjs/common';
import { UpdateSubscriptionHandler } from './update-subscription.handler';
import { PauseType } from 'src/subscriptions/types/pauseType';

@Injectable()
export class ScheduledUnPauseUpdateSubscriptionHandler extends UpdateSubscriptionHandler {
  protected calculateNewCreditEndDate(): undefined {
    return undefined;
  }

  protected getPauseType(): PauseType | null {
    return null;
  }

  protected async calculateNewCouponEndDate(): Promise<Date | undefined> {
    return Promise.resolve(undefined);
  }
}

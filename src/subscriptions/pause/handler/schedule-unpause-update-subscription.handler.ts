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

  protected shouldSetSubscriptionDates(): boolean {
    return false;
  }
}

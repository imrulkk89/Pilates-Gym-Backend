import { Injectable } from '@nestjs/common';
import { PauseStatusGuard } from './pause-status.guard';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class UnpauseStatusGuard extends PauseStatusGuard {
  protected userIsNotAllowed(status: string): boolean {
    const NOT_ALLOWED: boolean = true;
    const ALLOWED: boolean = false;

    const canPerformAction = {
      [SubscriptionStatus.PAUSED]: ALLOWED,
      [SubscriptionStatus.CANCELED]: NOT_ALLOWED,
      [SubscriptionStatus.ACTIVE]: NOT_ALLOWED,
      [SubscriptionStatus.NON_RENEWING]: NOT_ALLOWED,
      [SubscriptionStatus.SCHEDULED_CANCEL]: NOT_ALLOWED,
    };

    return canPerformAction[status] ?? NOT_ALLOWED;
  }
}

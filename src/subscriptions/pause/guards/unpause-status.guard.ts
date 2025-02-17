import { Injectable, Inject } from '@nestjs/common';
import { PauseStatusGuard } from './pause-status.guard';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  SubscriptionRespositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';

@Injectable()
export class UnpauseStatusGuard extends PauseStatusGuard {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    readonly subscriptionRepository: SubscriptionRespositoryInterface,
  ) {
    super(subscriptionRepository);
  }
  protected userIsNotAllowed(status: string): boolean {
    if (status === SubscriptionStatus.PAUSED) return this.ALLOWED;
    return this.NOT_ALLOWED;
  }

  protected getErrorMessage(status: string): string {
    return `Subscription in ${SubscriptionStatus[status]} status cannot be unpaused.`;
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { PauseType } from '@pronto-pilates/pronto-database';
import { SubscriptionStatusGuard } from 'src/subscriptions/guards/subscription-status.guard';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class UnPauseAllowedGuard extends SubscriptionStatusGuard {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {
    super(subscriptionRepository);
  }

  protected userIsNotAllowed(subscription: SubscriptionDetails): boolean {
    if (subscription.status === SubscriptionStatus.PAUSED) return this.ALLOWED;

    if (
      subscription.pause_type === PauseType.SCHEDULED &&
      subscription.status === SubscriptionStatus.ACTIVE
    ) {
      return this.ALLOWED;
    }

    return this.NOT_ALLOWED;
  }

  protected getErrorMessage(status: string): string {
    return `Subscription in ${status} status cannot be unpaused.`;
  }
}

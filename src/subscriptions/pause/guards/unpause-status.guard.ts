import { Injectable, Inject } from '@nestjs/common';
import { PauseType } from '@prisma/client';
import { PauseStatusGuard } from './pause-status.guard';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  SubscriptionRespositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';

@Injectable()
export class UnpauseStatusGuard extends PauseStatusGuard {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    readonly subscriptionRepository: SubscriptionRespositoryInterface,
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

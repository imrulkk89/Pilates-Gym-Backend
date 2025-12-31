import { Injectable, Inject } from '@nestjs/common';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { PauseType } from '@prisma/client';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { SubscriptionStatusGuard } from 'src/subscriptions/guards/subscription-status.guard';
import { SubscriptionErrorCode } from 'src/subscriptions/constants/error-codes.enum';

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

  protected getErrorCode(): string {
    return SubscriptionErrorCode.UNPAUSE_NOT_ALLOWED;
  }

  protected getErrorMessage(status: string): string {
    return `Subscription in ${status} status cannot be unpaused.`;
  }
}

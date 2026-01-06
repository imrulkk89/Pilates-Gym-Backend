import { Inject, Injectable } from '@nestjs/common';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionStatusGuard } from './subscription-status.guard';
import { SubscriptionDetails } from '../types/subscription';
import { SubscriptionErrorCode } from '../constants/error-codes.enum';

@Injectable()
export class FutureStatusGuard extends SubscriptionStatusGuard {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {
    super(subscriptionRepository);
  }

  protected userIsNotAllowed(subscription: SubscriptionDetails): boolean {
    if (subscription.status === SubscriptionStatus.FUTURE)
      return this.NOT_ALLOWED;

    return this.ALLOWED;
  }

  protected getErrorCode(): string {
    return SubscriptionErrorCode.FUTURE_STATUS_NOT_ALLOWED;
  }
}

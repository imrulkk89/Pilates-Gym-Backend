import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { SubscriptionStatusGuard } from 'src/subscriptions/guards/subscription-status.guard';

@Injectable()
export class PauseAllowedGuard extends SubscriptionStatusGuard {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {
    super(subscriptionRepository);
  }

  protected userIsNotAllowed(subscription: SubscriptionDetails): boolean {
    if (
      subscription.status === SubscriptionStatus.ACTIVE ||
      subscription.status === SubscriptionStatus.FUTURE ||
      subscription.status === SubscriptionStatus.IN_TRIAL
    ) {
      return this.ALLOWED;
    }

    return this.NOT_ALLOWED;
  }

  protected getErrorMessage(status: string): string {
    return `Subscription in ${status} status cannot be paused.`;
  }
}

import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  SubscriptionRespositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';

@Injectable()
export class PauseStatusGuard implements CanActivate {
  protected ALLOWED: boolean = false;
  protected NOT_ALLOWED: boolean = true;

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    readonly subscriptionRepository: SubscriptionRespositoryInterface,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const subscription: SubscriptionDetails =
      await this.subscriptionRepository.getSubscriptionByUserId(userId);

    if (this.userIsNotAllowed(subscription)) {
      throw new ForbiddenException(this.getErrorMessage(subscription.status));
    }
    return true;
  }

  protected userIsNotAllowed(subscription: SubscriptionDetails): boolean {
    if (
      subscription.status === SubscriptionStatus.ACTIVE ||
      subscription.status === SubscriptionStatus.FUTURE
    ) {
      return this.ALLOWED;
    }

    return this.NOT_ALLOWED;
  }

  protected getErrorMessage(status: string): string {
    return `Subscription in ${status} status cannot be paused.`;
  }
}

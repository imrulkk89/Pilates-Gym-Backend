import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  SubscriptionRespositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionDetails } from '../types/subscription';

@Injectable()
export abstract class SubscriptionStatusGuard implements CanActivate {
  // Note: These are reversed, since the `userIsNotAllowed` function is a negative
  // i.e. it must return `true` when the user is NOT allowed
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

  protected abstract userIsNotAllowed(
    subscription: SubscriptionDetails,
  ): boolean;

  protected getErrorMessage(status: string): string {
    return `Subscription in ${status} status cannot perform this action.`;
  }
}

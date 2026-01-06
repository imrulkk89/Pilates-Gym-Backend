import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionDetails } from '../types/subscription';
import { CustomHttpException } from 'src/common/exceptions/custom-http.exception';

@Injectable()
export abstract class SubscriptionStatusGuard implements CanActivate {
  // Note: These are reversed, since the `userIsNotAllowed` function is a negative
  // i.e. it must return `true` when the user is NOT allowed
  protected ALLOWED: boolean = false;
  protected NOT_ALLOWED: boolean = true;

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const subscription: SubscriptionDetails =
      await this.subscriptionRepository.getSubscriptionByUserId(userId);

    if (this.userIsNotAllowed(subscription)) {
      throw new CustomHttpException(
        this.getErrorMessage(subscription.status),
        HttpStatus.FORBIDDEN,
        this.getErrorCode(),
      );
    }
    return true;
  }

  protected abstract userIsNotAllowed(
    subscription: SubscriptionDetails,
  ): boolean;

  /**
   * Get the error code for this guard.
   * Must be implemented by subclasses to provide specific error codes.
   */
  protected abstract getErrorCode(): string;

  protected getErrorMessage(status: string): string {
    return `Subscription in ${status} status cannot perform this action.`;
  }
}

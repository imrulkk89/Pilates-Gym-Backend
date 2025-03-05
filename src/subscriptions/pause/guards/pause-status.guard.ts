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

@Injectable()
export class PauseStatusGuard implements CanActivate {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRespositoryInterface,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const subscriptionStatus: string =
      await this.subscriptionRepository.getSubscriptionStatus(userId);

    if (this.userIsNotAllowed(subscriptionStatus)) {
      throw new ForbiddenException(
        'You are not allowed to perform this action!',
      );
    }
    return true;
  }

  protected userIsNotAllowed(status: string): boolean {
    const NOT_ALLOWED: boolean = true;
    const ALLOWED: boolean = false;

    const canPerformAction = {
      [SubscriptionStatus.ACTIVE]: ALLOWED,
      [SubscriptionStatus.FUTURE]: ALLOWED,
      [SubscriptionStatus.PAUSED]: NOT_ALLOWED,
      [SubscriptionStatus.CANCELED]: NOT_ALLOWED,
      [SubscriptionStatus.NON_RENEWING]: NOT_ALLOWED,
      [SubscriptionStatus.SCHEDULED_CANCEL]: NOT_ALLOWED,
    };

    return canPerformAction[status] ?? NOT_ALLOWED;
  }
}

import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import {
  SubscriptionRepository,
  SubscriptionRepositoryToken,
} from 'src/subscriptions/repository/subscription.repository';

@Injectable()
export class PauseStatusGuard implements CanActivate {
  constructor(
    @Inject(SubscriptionRepositoryToken)
    private readonly subscriptionRepository: SubscriptionRepository,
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
      [SubscriptionStatus.PAUSED]: NOT_ALLOWED,
      [SubscriptionStatus.CANCELED]: NOT_ALLOWED,
      [SubscriptionStatus.ACTIVE]: ALLOWED,
      [SubscriptionStatus.NON_RENEWING]: ALLOWED,
      [SubscriptionStatus.SCHEDULED_CANCEL]: ALLOWED,
    };

    return canPerformAction[status] ?? NOT_ALLOWED;
  }
}

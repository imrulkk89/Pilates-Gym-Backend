import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PauseRepository } from '../repository/pause.repository';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class PauseStatusGuard implements CanActivate {
  constructor(private readonly pauseRepository: PauseRepository) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const userId: string = request.user['sub'];

    const subscriptionStatus: string =
      await this.pauseRepository.getSubscriptionStatus(userId);

    if (this.userIsNoAllowed(subscriptionStatus)) {
      throw new ForbiddenException(
        'You are not allowed to perform this action!',
      );
    }
    return true;
  }

  protected userIsNoAllowed(status: string): boolean {
    const NOT_ALLOWED: boolean = true;
    const ALLOWED: boolean = false;

    const canPerformAction = {
      [SubscriptionStatus.PAUSED]: NOT_ALLOWED,
      [SubscriptionStatus.CANCELED]: NOT_ALLOWED,
      [SubscriptionStatus.SCHEDULED_CANCEL]: NOT_ALLOWED,
      [SubscriptionStatus.ACTIVE]: ALLOWED,
      [SubscriptionStatus.NON_RENEWING]: ALLOWED,
    };

    return canPerformAction[status] ?? NOT_ALLOWED;
  }
}

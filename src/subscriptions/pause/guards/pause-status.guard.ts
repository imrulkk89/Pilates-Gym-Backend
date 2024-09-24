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

    if (this.userCanNotPause(subscriptionStatus)) {
      throw new ForbiddenException(
        'Only Active or Non-Renewal subscription can activate pause!',
      );
    }
    return true;
  }

  protected userCanNotPause(status: string): boolean {
    const CAN_NOT_PAUSE: boolean = true;
    const CAN_PAUSE: boolean = false;

    const canPause = {
      [SubscriptionStatus.PAUSED]: CAN_NOT_PAUSE,
      [SubscriptionStatus.CANCELED]: CAN_NOT_PAUSE,
      [SubscriptionStatus.SCHEDULED_CANCEL]: CAN_NOT_PAUSE,
      [SubscriptionStatus.ACTIVE]: CAN_PAUSE,
      [SubscriptionStatus.NON_RENEWING]: CAN_PAUSE,
    };

    return canPause[status] ?? CAN_NOT_PAUSE;
  }
}

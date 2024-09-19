import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

export class PauseContext {
  userId: string;
  pauseInfo: PauseSubscriptionDto;
  doorAccessRevoked: boolean;

  constructor(userId: string, pauseInfo: PauseSubscriptionDto) {
    this.userId = userId;
    this.pauseInfo = pauseInfo;
    this.doorAccessRevoked = true;
  }
}

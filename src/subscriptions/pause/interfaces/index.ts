import { Subscription } from '@prisma/client';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

export interface PauseManager {
  activatePause(
    userId: string,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<Subscription>;
}

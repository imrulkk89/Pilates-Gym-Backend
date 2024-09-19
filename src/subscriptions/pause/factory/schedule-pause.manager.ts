import { Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import { PauseManager } from '../interfaces';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

@Injectable()
export default class SchedulePauseManager implements PauseManager {
  constructor() {}
  async activatePause(
    userId: string,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<Subscription> {
    console.log(userId, pauseInfo);
    throw new Error('method not implemented yet!');
  }
}

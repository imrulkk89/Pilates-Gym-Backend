import { Injectable } from '@nestjs/common';
import { Subscription } from '@prisma/client';
import PauseFactory from './factory/pause.factory';
import { PauseSubscriptionDto } from '../dto/pause-subscription.dto';
import InstantPauseManager from './factory/instant-pause.manager';
import SchedulePauseManager from './factory/schedule-pause.manager';
import { PauseType } from '../types/pauseType';

@Injectable()
export class PauseService {
  constructor(
    private readonly pauseFactory: PauseFactory,
    private readonly instantPauseManager: InstantPauseManager,
    private readonly schedulePauseManager: SchedulePauseManager,
  ) {
    this.pauseFactory.setManager(PauseType.INSTANT, this.instantPauseManager);
    this.pauseFactory.setManager(
      PauseType.SCHEDULED,
      this.schedulePauseManager,
    );
  }

  async pauseSubscription(
    userId: string,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<Subscription> {
    const manager = this.pauseFactory.getManager(pauseInfo.pause_type);
    return await manager.activatePause(userId, pauseInfo);
  }
}

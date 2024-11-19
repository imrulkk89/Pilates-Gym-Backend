import { Injectable } from '@nestjs/common';
import { UpdateSubscriptionHandler } from './update-subscription.handler';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { differenceInDays, subDays } from 'date-fns';

@Injectable()
export class UnpauseUpdateSubscriptionHandler extends UpdateSubscriptionHandler {
  protected calculateNewCreditEndDate = (
    pauseInfo: PauseSubscriptionDto,
    oldCreditEndDate: Date,
  ): Date => {
    const totalPauseDays: number = differenceInDays(
      pauseInfo.resume_date,
      pauseInfo.pause_date,
    );
    return subDays(oldCreditEndDate, totalPauseDays);
  };
}

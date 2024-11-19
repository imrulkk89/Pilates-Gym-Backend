import { Injectable } from '@nestjs/common';
import { UpdateSubscriptionHandler } from './update-subscription.handler';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { differenceInDays, subDays } from 'date-fns';
import { PauseType } from '@prisma/client';

@Injectable()
export class UnpauseUpdateSubscriptionHandler extends UpdateSubscriptionHandler {
  protected calculateNewCreditEndDate = (
    pauseInfo: PauseSubscriptionDto,
    oldCreditEndDate: Date,
  ): Date => {
    const totalPauseDays: number = differenceInDays(
      pauseInfo.resume_date,
      new Date(),
    );
    const newCreditEndDate = subDays(oldCreditEndDate, totalPauseDays);
    return newCreditEndDate;
  };

  protected getPauseType(): PauseType | null {
    return null;
  }
}

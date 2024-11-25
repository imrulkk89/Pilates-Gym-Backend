import { Injectable } from '@nestjs/common';
import { UpdateSubscriptionHandler } from './update-subscription.handler';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { differenceInDays, startOfDay, subDays } from 'date-fns';
import { PauseType } from '@prisma/client';
import { toZonedTime } from 'date-fns-tz';

@Injectable()
export class UnpauseUpdateSubscriptionHandler extends UpdateSubscriptionHandler {
  protected calculateNewCreditEndDate = (
    pauseInfo: PauseSubscriptionDto,
    oldCreditEndDate: Date,
    studioTimezone?: string,
  ): Date => {
    const remainingPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(toZonedTime(new Date(), studioTimezone)),
    );
    const newCreditEndDate = subDays(oldCreditEndDate, remainingPauseDays);
    return newCreditEndDate;
  };

  protected getPauseType(): PauseType | null {
    return null;
  }
}

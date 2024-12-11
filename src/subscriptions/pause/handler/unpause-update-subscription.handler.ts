import { Injectable } from '@nestjs/common';
import { UpdateSubscriptionHandler } from './update-subscription.handler';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { differenceInDays, startOfDay, subDays } from 'date-fns';
import { PauseType } from '@prisma/client';
import { toZonedTime } from 'date-fns-tz';
import { PauseRepository } from '../repository/pause.repository';
import { HelperService } from 'src/helpers/helper.service';

@Injectable()
export class UnpauseUpdateSubscriptionHandler extends UpdateSubscriptionHandler {
  constructor(
    readonly pauseRepository: PauseRepository,
    readonly helperService: HelperService,
  ) {
    super(pauseRepository);
  }

  protected async calculateNewCreditEndDate(
    pauseInfo: PauseSubscriptionDto,
    oldCreditEndDate: Date,
    studioTimezone: string,
  ): Promise<Date> {
    const today = await this.helperService.getCurrentDate();

    const remainingPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(toZonedTime(today, studioTimezone)),
    );
    const newCreditEndDate = subDays(oldCreditEndDate, remainingPauseDays);
    return newCreditEndDate;
  }

  protected getPauseType(): PauseType | null {
    return null;
  }
}

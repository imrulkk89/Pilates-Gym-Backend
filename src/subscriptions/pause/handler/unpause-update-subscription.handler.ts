import { Injectable } from '@nestjs/common';
import { PauseType } from '@pronto-pilates/pronto-database';
import {
  differenceInDays,
  endOfDay,
  isBefore,
  startOfDay,
  subDays,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { HelperService } from 'src/helpers/helper.service';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { PauseRepository } from '../repository/pause.repository';
import { UpdateSubscriptionHandler } from './update-subscription.handler';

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
    const zonedToday = toZonedTime(today, studioTimezone);

    const remainingPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(zonedToday),
    );

    let updatedCreditEndDate: Date = subDays(
      oldCreditEndDate,
      remainingPauseDays,
    );

    // If the updated credit end date is in the past, set it end of day today
    // We use end of day today, since NBD is likely to be tomorrow at 1AM in this case
    if (isBefore(updatedCreditEndDate, zonedToday)) {
      updatedCreditEndDate = fromZonedTime(
        endOfDay(zonedToday),
        studioTimezone,
      );
    }

    return updatedCreditEndDate;
  }

  protected getPauseType(): PauseType | null {
    return null;
  }
}

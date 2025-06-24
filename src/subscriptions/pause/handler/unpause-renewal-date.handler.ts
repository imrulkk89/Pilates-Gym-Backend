import { Injectable } from '@nestjs/common';
import { Subscription } from 'chargebee-typescript/lib/resources';
import {
  addDays,
  addHours,
  differenceInDays,
  getUnixTime,
  isBefore,
  startOfDay,
  subDays,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { HelperService } from 'src/helpers/helper.service';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { RenewalDateHandler } from './renewal-date.handler';

@Injectable()
export class UnpauseRenewalDateHandler extends RenewalDateHandler {
  constructor(
    readonly chargebeeService: ChargebeeService,
    private readonly helperService: HelperService,
  ) {
    super(chargebeeService);
  }
  protected async calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: Subscription,
    studioTimezone: string,
  ): Promise<number> {
    const today = await this.helperService.getCurrentDate();
    const zonedToday = toZonedTime(today, studioTimezone);

    const remainingPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(zonedToday),
    );

    const currentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );

    let updatedRenewalDate: Date = subDays(
      currentRenewalDate,
      remainingPauseDays,
    );

    // If the updated renewal date is before today, set it to tomorrow at 1 AM
    if (isBefore(updatedRenewalDate, zonedToday)) {
      const tomorrow = addDays(zonedToday, 1);
      const newNbd = addHours(startOfDay(tomorrow), 1); // Set to 1 AM
      updatedRenewalDate = fromZonedTime(newNbd, studioTimezone); // Zone to UTC before saving to DB
    }

    return getUnixTime(updatedRenewalDate);
  }
}

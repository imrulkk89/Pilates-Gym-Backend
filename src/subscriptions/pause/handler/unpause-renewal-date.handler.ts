import { Injectable } from '@nestjs/common';
import { Subscription } from 'chargebee-typescript/lib/resources';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { RenewalDateHandler } from './renewal-date.handler';
import {
  addDays,
  differenceInDays,
  getUnixTime,
  startOfDay,
  subDays,
} from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { HelperService } from 'src/helpers/helper.service';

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
    studioTimezone?: string,
  ): Promise<number> {
    const today = await this.helperService.getCurrentDate();

    const remainingPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(toZonedTime(today, studioTimezone)),
    );

    const originalTotalPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(toZonedTime(pauseInfo.pause_date, studioTimezone)),
    );

    const currentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );

    let updatedRenewalDate: Date = subDays(
      currentRenewalDate,
      remainingPauseDays,
    );

    // According to our previous logic, we put the renewal date at the midnight.
    // If the remaining pause days are equal to the original total pause days,
    // then the setting the renewal date became prior that day which is not supported by the Chargebee API.
    // So we make the renewal date time at midnight 1 day after the current date.
    if (remainingPauseDays === originalTotalPauseDays) {
      const tomorrow = addDays(today, 1);
      updatedRenewalDate = startOfDay(toZonedTime(tomorrow, studioTimezone));
    }

    return getUnixTime(updatedRenewalDate);
  }
}

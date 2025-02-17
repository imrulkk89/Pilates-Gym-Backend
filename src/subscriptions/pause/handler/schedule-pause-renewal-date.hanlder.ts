import { Injectable } from '@nestjs/common';
import { RenewalDateHandler } from './renewal-date.handler';
import { Subscription } from 'chargebee-typescript/lib/resources';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import {
  addDays,
  differenceInDays,
  getUnixTime,
  startOfDay,
  subMinutes,
} from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

@Injectable()
export class SchedulePauseRenewalDateHandler extends RenewalDateHandler {
  protected async calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: Subscription,
    studioTimezone: string,
  ): Promise<number> {
    const totalPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(toZonedTime(pauseInfo.pause_date, studioTimezone)),
    );

    const currentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );
    const newRenewalDate: Date = addDays(currentRenewalDate, totalPauseDays);
    const adjustedRenewalDate: Date = subMinutes(newRenewalDate, 10);
    return getUnixTime(adjustedRenewalDate);
  }
}

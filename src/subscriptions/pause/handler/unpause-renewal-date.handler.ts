import { Injectable } from '@nestjs/common';
import { Subscription } from 'chargebee-typescript/lib/resources';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { RenewalDateHandler } from './renewal-date.handler';
import { differenceInDays, getUnixTime, startOfDay, subDays } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

@Injectable()
export class UnpauseRenewalDateHandler extends RenewalDateHandler {
  protected calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: Subscription,
    studioTimezone?: string,
  ): number {
    const totalPauseDays: number = differenceInDays(
      toZonedTime(startOfDay(pauseInfo.resume_date), studioTimezone),
      toZonedTime(startOfDay(new Date()), studioTimezone),
    );

    const currentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );
    const updatedRenewalDate: Date = subDays(
      currentRenewalDate,
      totalPauseDays,
    );

    return getUnixTime(updatedRenewalDate);
  }
}

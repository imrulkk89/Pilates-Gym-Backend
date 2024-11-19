import { Injectable } from '@nestjs/common';
import { Subscription } from 'chargebee-typescript/lib/resources';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { RenewalDateHandler } from './renewal-date.handler';
import { differenceInDays, getUnixTime, subDays } from 'date-fns';

@Injectable()
export class UnpauseRenewalDateHandler extends RenewalDateHandler {
  protected calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: Subscription,
  ): number {
    const totalPauseDays: number = differenceInDays(
      pauseInfo.resume_date,
      pauseInfo.pause_date,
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

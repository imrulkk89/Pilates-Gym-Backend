import { Injectable } from '@nestjs/common';
import { Subscription } from 'chargebee-typescript/lib/resources';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { RenewalDateHandler } from './renewal-date.handler';
import { differenceInDays, getUnixTime, startOfDay, subDays } from 'date-fns';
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
    const totalPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(
        toZonedTime(await this.helperService.getCurrentDate(), studioTimezone),
      ),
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

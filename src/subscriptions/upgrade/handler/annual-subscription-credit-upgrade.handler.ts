import { Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { CreditUpgradeHandler } from './credit-upgrade.handler';
import { addMonths, endOfDay, subDays } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';

@Injectable()
export class AnnualSubscriptionCreditUpgradeHandler extends CreditUpgradeHandler {
  protected calculateNewCreditEndDate(
    cbSubscription: ChargebeeSubscription,
    userSubscription: SubscriptionResponseDto,
  ): Date {
    // Calculate new credit end date
    const studioTimezone: string = userSubscription.studio.timezone;
    const creditStartDate: Date = new Date(
      cbSubscription.current_term_start * 1000,
    );
    const startDateStudioTimeZone: Date = toZonedTime(
      creditStartDate,
      studioTimezone,
    );

    const creditEndDate: Date = fromZonedTime(
      addMonths(endOfDay(subDays(startDateStudioTimeZone, 1)), 1),
      studioTimezone,
    );

    return creditEndDate;
  }
}

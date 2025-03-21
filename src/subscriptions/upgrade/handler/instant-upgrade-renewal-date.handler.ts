import { Injectable } from '@nestjs/common';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { addMinutes, getUnixTime, startOfDay } from 'date-fns';
import { Result } from 'chargebee-typescript/lib/result';
import { UpgradeContext } from './context/upgrade-context';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { exponentialBackoff } from 'src/helpers/exp-backoff';
import { ChargebeeService } from 'src/chargebee/chargebee.service';

@Injectable()
export class InstantUpgradeRenewalDateHandler extends BaseChainHandler<UpgradeContext> {
  constructor(readonly chargebeeService: ChargebeeService) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { chargebeeSubscription, userSubscription } = context;
    const nextBillingDate: number = this.calculateNextBillingDate(
      chargebeeSubscription,
      userSubscription,
    );

    const { subscription: updatedChargebeeSubscription }: Result =
      await exponentialBackoff(() =>
        this.chargebeeService.updateNextBillingDate(
          chargebeeSubscription.id,
          nextBillingDate,
        ),
      );

    context.chargebeeSubscription = updatedChargebeeSubscription;
    return context;
  }

  protected calculateNextBillingDate(
    cbSubscription: ChargebeeSubscription,
    userSubscription: SubscriptionResponseDto,
  ) {
    const studioTimezone: string = userSubscription.studio.timezone;
    const currentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );

    // Set renewal date to 1:00 AM of the day
    const newRenewalDate: Date = addMinutes(
      startOfDay(toZonedTime(currentRenewalDate, studioTimezone)),
      60,
    );

    const newRenewalDateInUTC: Date = fromZonedTime(
      newRenewalDate,
      studioTimezone,
    );

    return getUnixTime(newRenewalDateInUTC);
  }
}

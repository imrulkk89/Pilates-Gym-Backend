import { Injectable } from '@nestjs/common';
import { CreditUpgradeHandler } from './credit-upgrade.handler';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';

@Injectable()
export class FutureSubscriptionCreditUpgradeHandler extends CreditUpgradeHandler {
  protected calculateNewCreditEndDate(
    cbSubscription: ChargebeeSubscription,
    userSubscription: SubscriptionResponseDto,
  ): Date {
    return userSubscription.credit_end_date;
  }
  protected async updateNonExpiringCredits(): Promise<number | undefined> {
    return undefined;
  }
}

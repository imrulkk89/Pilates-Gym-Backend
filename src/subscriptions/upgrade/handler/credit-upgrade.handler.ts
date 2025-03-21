import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { endOfDay, subDays, addMonths } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { ChargebeePlanPrice } from 'src/chargebee/types';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { CreditStatus } from 'src/credit-history/types';

@Injectable()
export class CreditUpgradeHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    private readonly subscriptionHelper: SubscriptionHelper,
    private readonly creditHistoryService: CreditHistoryService,
  ) {
    super();
  }
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { chargebeeSubscription, userSubscription } = context;
    const newCreditEndDate = this.calculateNewCreditEndDate(
      chargebeeSubscription,
      userSubscription,
    );

    const newPriceIds: string[] = this.subscriptionHelper.getNewPriceIds(
      chargebeeSubscription,
    );

    const newPlan: ChargebeePlanPrice =
      await this.subscriptionHelper.getSelectedPlan(newPriceIds);

    const updatedNonExpiringCredits: number | undefined =
      await this.updateNonExpiringCredits(userSubscription);

    if (updatedNonExpiringCredits) {
      context.userSubscription.user.non_expiring_credits =
        updatedNonExpiringCredits;
    }

    context.userSubscription.user.regular_credits = newPlan.total_class;
    context.userSubscription.credit_end_date = newCreditEndDate;
    return context;
  }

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

  protected async updateNonExpiringCredits(
    userSubscription: SubscriptionResponseDto,
  ): Promise<number | undefined> {
    const currentCreditStatus: CreditStatus =
      await this.creditHistoryService.getCurrentMonthCreditStatus(
        userSubscription.user_id,
      );

    const existingNonExpiringCredits: number | null =
      userSubscription.user.non_expiring_credits;

    const remainingCredits: number =
      currentCreditStatus?.remaining_credits ?? 0;

    if (userSubscription.user.non_expiring_credits) return remainingCredits;

    return existingNonExpiringCredits + remainingCredits;
  }
}

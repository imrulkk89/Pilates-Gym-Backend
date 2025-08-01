import { Injectable } from '@nestjs/common';
import { ScheduledJobType } from '@pronto-pilates/pronto-database';
import { addMinutes } from 'date-fns';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeContext } from './context/upgrade-context';

@Injectable()
export class AnnualSubscriptionCreditRenewHandler extends BaseChainHandler<UpgradeContext> {
  constructor(readonly schedulerService: SchedulerService) {
    super();
  }

  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { userSubscription } = context;
    const executeAt: Date = this.getCronJobExecutionTime(userSubscription);

    this.schedulerService.createOrUpdateSchedule(
      executeAt,
      ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW,
      true,
      { subscription_id: userSubscription.id },
    );

    return context;
  }

  protected getCronJobExecutionTime(
    userSubscription: SubscriptionResponseDto,
  ): Date {
    if (userSubscription.user.email.includes('prontotest.com')) {
      return addMinutes(new Date(), 10);
    }

    return userSubscription.credit_end_date;
  }
}

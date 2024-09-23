import { Injectable } from '@nestjs/common';
import { ChainOfResponsibilityStep } from '@webquarx/design-patterns';
import { addDays, differenceInDays, getUnixTime } from 'date-fns';
import { Result } from 'chargebee-typescript/lib/result';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { PauseType } from 'src/subscriptions/types/pauseType';

@Injectable()
export class PushBackRenewalHandler extends ChainOfResponsibilityStep {
  constructor(private readonly chargebeeService: ChargebeeService) {
    super();
  }
  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, chargebeeSubscription } = context;

    const nextBillingDate: number = this.calculateNextBillingDate(
      pauseInfo,
      chargebeeSubscription,
    );

    const { subscription: updatedChargebeeSubscription }: Result =
      await this.chargebeeService.updateNextBillingDate(
        chargebeeSubscription.id,
        nextBillingDate,
      );

    context.chargebeeSubscription = updatedChargebeeSubscription;

    return await super.execute(context);
  }

  protected calculateNextBillingDate(
    pauseInfo: PauseSubscriptionDto,
    cbSubscription: ChargebeeSubscription,
  ): number {
    let pauseDate: Date = new Date();
    if (pauseInfo.pause_type === PauseType.SCHEDULED)
      pauseDate = new Date(pauseInfo.pause_date);

    const resumeDate: Date = new Date(pauseInfo.resume_date);
    const totalPauseDays: number = differenceInDays(resumeDate, pauseDate);

    const presentRenewalDate: Date = new Date(
      cbSubscription.next_billing_at * 1000,
    );
    const newRenewalDate: Date = addDays(presentRenewalDate, totalPauseDays);

    return getUnixTime(newRenewalDate);
  }
}

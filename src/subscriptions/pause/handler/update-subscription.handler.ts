import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { addDays, differenceInDays, endOfDay, getUnixTime } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';

export type PrevContext = {
  chargebee_id: string;
  pause_date: number;
  resume_date: number;
  activated_at: number;
  next_billing_at: number;
  status: string;
};

@Injectable()
export class UpdateSubscriptionHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(private readonly pauseRepository: PauseRepository) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, chargebeeSubscription, subscriptionDetails } = context;

    if (this.isNotPaused(chargebeeSubscription)) {
      throw new HttpException(
        'subscription did not pause in Chargebee!',
        HttpStatus.EXPECTATION_FAILED,
      );
    }

    const totalPauseDays: number = differenceInDays(
      pauseInfo.resume_date,
      pauseInfo.pause_date,
    );

    const newCreditEndDate: Date = this.calculateCreditEndDate(
      totalPauseDays,
      subscriptionDetails.credit_end_date,
      subscriptionDetails.studio.timezone,
    );

    context.subscriptionDetails = await this.pauseRepository.updateSubscription(
      context.chargebeeSubscription,
      newCreditEndDate,
    );

    return context;
  }

  cloneContext(context: PauseContext): PrevContext {
    const { subscriptionDetails } = context;
    return {
      chargebee_id: subscriptionDetails.chargebee_id,
      pause_date: null,
      resume_date: null,
      activated_at: this.convertToChargebeeTime(
        subscriptionDetails.activated_date,
      ),
      next_billing_at: this.convertToChargebeeTime(
        subscriptionDetails.next_billing_date,
      ),
      status: SubscriptionStatus.ACTIVE,
    };
  }

  async rollback(context: PrevContext): Promise<void> {
    await this.pauseRepository.updateSubscription(context);
  }

  protected isNotPaused(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status !== SubscriptionStatus.PAUSED;
  }

  protected convertToChargebeeTime(originalTime: Date): number {
    return getUnixTime(originalTime) / 1000;
  }

  protected calculateCreditEndDate = (
    totalPauseDays: number,
    oldCreditEndDate: Date,
    studioTimezone: string,
  ): Date => {
    const creditEndDate: Date = fromZonedTime(
      endOfDay(addDays(new Date(oldCreditEndDate), totalPauseDays)),
      studioTimezone,
    );

    return creditEndDate;
  };
}

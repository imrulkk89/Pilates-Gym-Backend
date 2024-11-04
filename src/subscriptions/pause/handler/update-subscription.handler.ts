import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { getUnixTime } from 'date-fns';
import { CreditPackDate } from 'src/subscriptions/types/subscription';
import { calculateCreditPackDates } from 'src/subscriptions/helpers';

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
    const { chargebeeSubscription, subscriptionDetails } = context;

    if (this.isNotPaused(chargebeeSubscription)) {
      throw new HttpException(
        'subscription did not pause in Chargebee!',
        HttpStatus.EXPECTATION_FAILED,
      );
    }

    const cbNextBillingDate: Date = new Date(
      chargebeeSubscription.next_billing_at * 1000,
    );

    const updatedCreditPackDates: CreditPackDate = calculateCreditPackDates(
      subscriptionDetails.studio.timezone,
      cbNextBillingDate,
    );

    context.subscriptionDetails = await this.pauseRepository.updateSubscription(
      context.chargebeeSubscription,
      updatedCreditPackDates,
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
}

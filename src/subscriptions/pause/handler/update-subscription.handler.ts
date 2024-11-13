import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { addDays, differenceInDays, getUnixTime } from 'date-fns';
import { PauseType } from '@prisma/client';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

type PrevContext = {
  chargebee_id: string;
  pause_date: number;
  resume_date: number;
  activated_at: number;
  next_billing_at: number;
  status: string;
  pause_type: PauseType;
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

    if (
      pauseInfo.pause_type === PauseType.INSTANT &&
      this.isNotPaused(chargebeeSubscription)
    ) {
      throw new HttpException(
        'subscription did not pause in Chargebee!',
        HttpStatus.EXPECTATION_FAILED,
      );
    }

    const newCreditEndDate: Date = this.calculateNewCreditEndDate(
      pauseInfo,
      subscriptionDetails.credit_end_date,
    );

    const pauseTypeEnum: PauseType =
      pauseInfo.pause_type == 'INSTANT'
        ? PauseType.INSTANT
        : PauseType.SCHEDULED;

    context.subscriptionDetails = await this.pauseRepository.updateSubscription(
      context.chargebeeSubscription,
      pauseTypeEnum,
      newCreditEndDate,
    );

    return context;
  }

  cloneContext(context: PauseContext): PrevContext {
    const { pauseInfo, subscriptionDetails } = context;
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
      pause_type:
        pauseInfo.pause_type == 'INSTANT'
          ? PauseType.INSTANT
          : PauseType.SCHEDULED,
    };
  }

  async rollback(context: PrevContext): Promise<void> {
    const pauseType: PauseType = context.pause_type;
    await this.pauseRepository.updateSubscription(context, pauseType);
  }

  protected isNotPaused(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status !== SubscriptionStatus.PAUSED;
  }

  protected convertToChargebeeTime(originalTime: Date): number {
    return getUnixTime(originalTime) / 1000;
  }

  protected calculateNewCreditEndDate = (
    pauseInfo: PauseSubscriptionDto,
    oldCreditEndDate: Date,
  ): Date => {
    const totalPauseDays: number = differenceInDays(
      pauseInfo.resume_date,
      pauseInfo.pause_date,
    );
    return addDays(oldCreditEndDate, totalPauseDays);
  };
}

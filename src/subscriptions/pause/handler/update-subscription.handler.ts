import { Injectable } from '@nestjs/common';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from './context/pause-context';
import { PauseRepository } from '../repository/pause.repository';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { addDays, differenceInDays, getUnixTime, startOfDay } from 'date-fns';
import { PauseType } from '@prisma/client';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { toZonedTime } from 'date-fns-tz';

type PrevContext = {
  chargebee_id: string;
  pause_date: number;
  resume_date: number;
  current_term_end: number;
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
    const { pauseInfo, subscriptionDetails } = context;

    const studioTimezone = subscriptionDetails.studio.timezone;

    const newCreditEndDate: Date | undefined = this.calculateNewCreditEndDate(
      pauseInfo,
      subscriptionDetails.credit_end_date,
      studioTimezone,
    );

    const pauseTypeEnum: PauseType = this.getPauseType(pauseInfo);

    context.subscriptionDetails = await this.pauseRepository.updateSubscription(
      context.chargebeeSubscription,
      pauseTypeEnum,
      newCreditEndDate,
      {
        setSubscriptionDates: this.shouldSetSubscriptionDates(),
      },
    );

    return context;
  }

  cloneContext(context: PauseContext): PrevContext {
    const { pauseInfo, subscriptionDetails } = context;
    const prevSubscriptionState: PrevContext = {
      chargebee_id: subscriptionDetails.chargebee_id,
      pause_date: null,
      resume_date: null,
      current_term_end: this.convertToChargebeeTime(
        subscriptionDetails.end_date,
      ),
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

    return prevSubscriptionState;
  }

  async rollback(context: PrevContext): Promise<void> {
    const pauseType: PauseType = context.pause_type;
    await this.pauseRepository.updateSubscription(context, pauseType);
  }

  protected isNotPaused(cbSubscription: ChargebeeSubscription): boolean {
    return cbSubscription.status !== SubscriptionStatus.PAUSED;
  }

  protected convertToChargebeeTime(originalTime: Date): number {
    return getUnixTime(originalTime);
  }

  protected calculateNewCreditEndDate(
    pauseInfo: PauseSubscriptionDto,
    oldCreditEndDate: Date,
    studioTimezone: string,
  ): Date {
    const totalPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(toZonedTime(pauseInfo.pause_date, studioTimezone)),
    );
    return addDays(oldCreditEndDate, totalPauseDays);
  }

  protected getPauseType(pauseInfo?: PauseSubscriptionDto): PauseType | null {
    if (pauseInfo)
      return pauseInfo.pause_type == 'INSTANT'
        ? PauseType.INSTANT
        : PauseType.SCHEDULED;

    return null;
  }

  protected shouldSetSubscriptionDates(): boolean {
    return true;
  }
}

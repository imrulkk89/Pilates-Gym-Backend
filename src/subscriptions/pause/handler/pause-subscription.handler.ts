import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import {
  addSeconds,
  getHours,
  getMinutes,
  getUnixTime,
  startOfDay,
} from 'date-fns';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { RollbackChainHandler } from 'src/common/lib/chain/rollback-chain.handler';
import { PauseContext } from './context/pause-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { exponentialBackoff } from 'src/helpers/exp-backoff';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';

type PrevContext = {
  prevChargebeeState: ChargebeeSubscription;
};

@Injectable()
export class PauseSubscriptionHandler extends RollbackChainHandler<
  PauseContext,
  PrevContext
> {
  constructor(private readonly chargebeeService: ChargebeeService) {
    super();
  }

  protected async execute(context: PauseContext): Promise<PauseContext> {
    return await this.pauseSubscription(context);
  }

  cloneContext(context: PauseContext): PrevContext {
    return {
      prevChargebeeState: context.chargebeeSubscription,
    };
  }

  async rollback(context: PrevContext): Promise<void> {
    const { prevChargebeeState } = context;
    await this.chargebeeService.reactivatePausedSubs(prevChargebeeState.id);
  }

  protected async pauseSubscription(
    context: PauseContext,
  ): Promise<PauseContext> {
    const { pauseInfo } = context;

    switch (pauseInfo.pause_type) {
      case PauseType.INSTANT:
        context = await this.activateInstantPause(context);
        break;
      case PauseType.SCHEDULED:
        context = await this.activateScheduledPause(context);
        break;
      default:
        throw new HttpException(
          'Pause Type did not match',
          HttpStatus.BAD_REQUEST,
        );
    }

    return context;
  }

  protected async activateInstantPause(
    context: PauseContext,
  ): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails } = context;

    const timezone = subscriptionDetails.studio.timezone;
    const zonedResumeDate = toZonedTime(
      new Date(pauseInfo.resume_date),
      timezone,
    );

    const resumeDate: Date = fromZonedTime(
      startOfDay(zonedResumeDate),
      timezone,
    );
    const subscriptionResumeAt: number = getUnixTime(resumeDate);

    context.chargebeeSubscription = await exponentialBackoff(() =>
      this.chargebeeService.pauseSubscriptionInstantly(
        subscriptionDetails.chargebee_id,
        subscriptionResumeAt,
        {
          headers: {
            'chargebee-event-webhook': 'all-disabled',
          },
        },
      ),
    );

    return context;
  }

  protected async activateScheduledPause(
    context: PauseContext,
  ): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails } = context;

    const timezone = subscriptionDetails.studio.timezone;
    const zonedPauseDate: Date = toZonedTime(
      new Date(pauseInfo.pause_date),
      timezone,
    );
    const pauseDate: Date = fromZonedTime(startOfDay(zonedPauseDate), timezone);

    const zonedResumeDate: Date = toZonedTime(
      new Date(pauseInfo.resume_date),
      timezone,
    );
    const resumeDate: Date = fromZonedTime(
      startOfDay(zonedResumeDate),
      timezone,
    );

    // Temp override of pause start date for testing
    // To simulate multiple pauses at the same time, set start time to either:
    // - half past the current hour
    // - OR the next hour
    const startTime = new Date();
    let hour = getHours(startTime);
    const minutes = getMinutes(startTime) > 30 ? 0 : 30;

    if (minutes === 0) hour += 1;

    const pauseStartTime = startTime.setHours(hour, minutes, 0, 0);

    const subscriptionPauseAt: number = getUnixTime(
      addSeconds(pauseStartTime, 30),
    );
    // const subscriptionPauseAt: number = getUnixTime(pauseDate);
    const subscriptionResumeAt: number = getUnixTime(resumeDate);

    context.chargebeeSubscription = await exponentialBackoff(() =>
      this.chargebeeService.pauseSubscriptionSchedule(
        subscriptionDetails.chargebee_id,
        subscriptionPauseAt,
        subscriptionResumeAt,
      ),
    );

    return context;
  }
}

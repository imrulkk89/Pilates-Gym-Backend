import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ChainOfResponsibilityStep } from '@webquarx/design-patterns';
import { getUnixTime } from 'date-fns';
import { PauseContext } from './context/pause-context';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseType } from 'src/subscriptions/types/pauseType';

@Injectable()
export class PauseSubscriptionHandler extends ChainOfResponsibilityStep {
  constructor(private readonly chargebeeService: ChargebeeService) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo } = context;

    switch (pauseInfo.pause_type) {
      case PauseType.INSTANT:
        context = await this.activateInstantPause(context);
        break;
      case PauseType.SCHEDULED:
        console.log();
        break;
      default:
        throw new HttpException(
          'Pause Type did not match',
          HttpStatus.BAD_REQUEST,
        );
    }
    return await super.execute(context);
  }

  protected async activateInstantPause(
    context: PauseContext,
  ): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails } = context;
    const subscriptionResumeAt: number = getUnixTime(
      new Date(pauseInfo.resume_date),
    );

    context.chargebeeSubscription =
      await this.chargebeeService.pauseSubscriptionInstantly(
        subscriptionDetails.chargebee_id,
        subscriptionResumeAt,
      );

    return context;
  }
}

import { Injectable } from '@nestjs/common';
import { PauseContext } from './context/pause-context';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { addMinutes, getUnixTime } from 'date-fns';

@Injectable()
export class ScheduledPauseAdjustDateHandler extends BaseChainHandler<PauseContext> {
  constructor() {
    super();
  }

  protected async execute(context: PauseContext): Promise<PauseContext> {
    const { chargebeeSubscription } = context;

    const adjustedPauseDate = new Date(chargebeeSubscription.pause_date * 1000);

    const originalPauseDate = addMinutes(adjustedPauseDate, 10);
    context.chargebeeSubscription.pause_date = getUnixTime(originalPauseDate);

    return context;
  }
}

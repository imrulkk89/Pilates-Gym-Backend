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

    // keep the old next_billing_at and ignore updating it
    context.chargebeeSubscription.next_billing_at = undefined;

    return context;
  }
}

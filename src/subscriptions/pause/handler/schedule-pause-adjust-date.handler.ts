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

    if (this.shouldUnsetNextBillingDate()) {
      //Unset next_billing_at to avoid updating NBD on our DB in pause repository
      context.chargebeeSubscription.next_billing_at = undefined;
    }

    return context;
  }

  protected shouldUnsetNextBillingDate(): boolean {
    return true;
  }
}

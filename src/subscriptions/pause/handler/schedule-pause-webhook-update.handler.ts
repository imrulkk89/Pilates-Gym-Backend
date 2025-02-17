import { Injectable } from '@nestjs/common';
import { PauseContext } from './context/pause-context';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { addMinutes, getUnixTime } from 'date-fns';

@Injectable()
export class ScheduledPauseWebhookDateHandler extends BaseChainHandler<PauseContext> {
  constructor() {
    super();
  }

  protected async execute(context: PauseContext): Promise<PauseContext> {
    const { chargebeeSubscription } = context;

    let adjustedRenewalDate = new Date(
      chargebeeSubscription.next_billing_at * 1000,
    );

    adjustedRenewalDate = addMinutes(adjustedRenewalDate, 10);

    context.chargebeeSubscription.next_billing_at =
      getUnixTime(adjustedRenewalDate);

    return context;
  }
}

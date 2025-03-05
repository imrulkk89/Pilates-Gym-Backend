import { Injectable } from '@nestjs/common';
import { ScheduledPauseAdjustDateHandler } from './schedule-pause-adjust-date.handler';

@Injectable()
export class WebhookPauseAdjustDateHandler extends ScheduledPauseAdjustDateHandler {
  constructor() {
    super();
  }

  protected shouldUnsetNextBillingDate(): boolean {
    return false;
  }
}

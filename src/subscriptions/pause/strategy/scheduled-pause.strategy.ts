import { SubscriptionDetails } from '../../types/subscription';
import { PauseActionStrategy } from '../../types/pauseType';
import { AnalyticsHandler } from '../handler/analytics.handler';
import { PauseContext } from '../handler/context/pause-context';
import { PauseSubscriptionHandler } from '../handler/pause-subscription.handler';
import { CancelScheduledClassHandler } from '../handler/cancel-scheduled-class.handler';
import { ScheduledPauseUpdateSubscriptionHandler } from '../handler/schedule-pause-update-subscription.handler';
import { EmailHandler } from '../handler/email.handler';
import { UnpauseSubscriptionHandler } from '../handler/unpause-subscription.handler';
import { ScheduledUnPauseUpdateSubscriptionHandler } from '../handler/schedule-unpause-update-subscription.handler';
import { ScheduledPauseAdjustDateHandler } from '../handler/schedule-pause-adjust-date.handler';

export class ScheduledPauseStrategy implements PauseActionStrategy {
  constructor(
    private readonly pauseSubscriptionHandler: PauseSubscriptionHandler,
    private readonly schedulePauseUpdateHandler: ScheduledPauseUpdateSubscriptionHandler,
    private readonly cancelScheduledClassHandler: CancelScheduledClassHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly unpauseSubscriptionHandler: UnpauseSubscriptionHandler,
    private readonly scheduledUnpauseUpdateSubscriptionHandler: ScheduledUnPauseUpdateSubscriptionHandler,
    private readonly scheduledPauseAdjustDateHandler: ScheduledPauseAdjustDateHandler,
    private readonly emailHandler: EmailHandler,
  ) {}

  async activate(context: PauseContext): Promise<SubscriptionDetails> {
    this.pauseSubscriptionHandler
      .setNext(this.scheduledPauseAdjustDateHandler)
      .setNext(this.schedulePauseUpdateHandler)
      .setNext(this.cancelScheduledClassHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    const finalContext = await this.pauseSubscriptionHandler.handle(context);
    return finalContext.subscriptionDetails;
  }

  async manualEndPause(context: PauseContext): Promise<SubscriptionDetails> {
    // At this point pause is scheduled on chargebee
    // and sub has pause dates and type
    // But nothing else needs to change
    this.unpauseSubscriptionHandler
      .setNext(this.scheduledUnpauseUpdateSubscriptionHandler)
      .setNext(this.emailHandler);

    const finalContext = await this.unpauseSubscriptionHandler.handle(context);
    return finalContext.subscriptionDetails;
  }
}

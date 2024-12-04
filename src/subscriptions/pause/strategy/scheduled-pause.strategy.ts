import { SubscriptionDetails } from '../../types/subscription';
import { PauseActivationStrategy } from '../../types/pauseType';
import { AnalyticsHandler } from '../handler/analytics.handler';
import { PauseContext } from '../handler/context/pause-context';
import { PauseSubscriptionHandler } from '../handler/pause-subscription.handler';
import { CancelScheduledClassHandler } from '../handler/cancel-scheduled-class.handler';
import { ScheduledPauseUpdateSubscriptionHandler } from '../handler/schedule-pause-update-subscription.handler';

export class ScheduledPauseStrategy implements PauseActivationStrategy {
  constructor(
    private readonly pauseSubscriptionHandler: PauseSubscriptionHandler,
    private readonly schedulePauseUpdateHandler: ScheduledPauseUpdateSubscriptionHandler,
    private readonly cancelScheduledClassHandler: CancelScheduledClassHandler,
    private readonly analyticsHandler: AnalyticsHandler,
  ) {}

  async activate(context: PauseContext): Promise<SubscriptionDetails> {
    this.pauseSubscriptionHandler
      .setNext(this.schedulePauseUpdateHandler)
      .setNext(this.cancelScheduledClassHandler)
      .setNext(this.analyticsHandler);

    const finalContext = await this.pauseSubscriptionHandler.handle(context);
    return finalContext.subscriptionDetails;
  }
}

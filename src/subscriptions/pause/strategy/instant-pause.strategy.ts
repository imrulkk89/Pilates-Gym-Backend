import { PauseContext } from '../handler/context/pause-context';
import { RenewalDateHandler } from '../handler/renewal-date.handler';
import { PauseSubscriptionHandler } from '../handler/pause-subscription.handler';
import { AnalyticsHandler } from '../handler/analytics.handler';
import { UpdateSubscriptionHandler } from '../handler/update-subscription.handler';
import { RevokeDoorAccessHandler } from '../handler/revoke-door-access.handler';
import { CancelScheduledClassHandler } from '../handler/cancel-scheduled-class.handler';
import { SubscriptionDetails } from '../../types/subscription';
import { PauseActivationStrategy } from '../../types/pauseType';

export class InstantPauseStrategy implements PauseActivationStrategy {
  constructor(
    private readonly renewalDateHandler: RenewalDateHandler,
    private readonly pauseSubscriptionHandler: PauseSubscriptionHandler,
    private readonly updateSubscriptionHandler: UpdateSubscriptionHandler,
    private readonly cancelScheduledClassHandler: CancelScheduledClassHandler,
    private readonly revokeDoorAccessHandler: RevokeDoorAccessHandler,
    private readonly analyticsHandler: AnalyticsHandler,
  ) {}

  async activate(context: PauseContext): Promise<SubscriptionDetails> {
    this.renewalDateHandler
      .setNext(this.pauseSubscriptionHandler)
      .setNext(this.updateSubscriptionHandler)
      .setNext(this.cancelScheduledClassHandler)
      .setNext(this.revokeDoorAccessHandler)
      .setNext(this.analyticsHandler);

    const finalContext = await this.renewalDateHandler.handle(context);
    return finalContext.subscriptionDetails;
  }
}

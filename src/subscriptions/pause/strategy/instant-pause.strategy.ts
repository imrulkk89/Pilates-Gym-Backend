import { PauseContext } from '../handler/context/pause-context';
import { RenewalDateHandler } from '../handler/renewal-date.handler';
import { PauseSubscriptionHandler } from '../handler/pause-subscription.handler';
import { AnalyticsHandler } from '../handler/analytics.handler';
import { UpdateSubscriptionHandler } from '../handler/update-subscription.handler';
import { RevokeDoorAccessHandler } from '../handler/revoke-door-access.handler';
import { CancelScheduledClassHandler } from '../handler/cancel-scheduled-class.handler';
import { SubscriptionDetails } from '../../types/subscription';
import { PauseActivationStrategy } from '../../types/pauseType';
import { EmailHandler } from '../handler/email.handler';
import { UnpauseSubscriptionHandler } from '../handler/unpause-subscription.handler';
import { UnpauseRenewalDateHandler } from '../handler/unpause-renewal-date.handler';
import { AllowDoorAccessHandler } from '../handler/allow-door-access.handler';
import { UnpauseAnalyticsHandler } from '../handler/unpause-analytics.handler';
import { UnpauseUpdateSubscriptionHandler } from '../handler/unpause-update-subscription.handler';

export class InstantPauseStrategy implements PauseActivationStrategy {
  constructor(
    private readonly renewalDateHandler: RenewalDateHandler,
    private readonly pauseSubscriptionHandler: PauseSubscriptionHandler,
    private readonly updateSubscriptionHandler: UpdateSubscriptionHandler,
    private readonly cancelScheduledClassHandler: CancelScheduledClassHandler,
    private readonly revokeDoorAccessHandler: RevokeDoorAccessHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly unpauseSubscriptionHandler: UnpauseSubscriptionHandler,
    private readonly unpauseRenewalDateHandler: UnpauseRenewalDateHandler,
    private readonly allowDoorAccessHandler: AllowDoorAccessHandler,
    private readonly unpauseAnalyticsHandler: UnpauseAnalyticsHandler,
    private readonly unpauseUpdateSubscriptionHandler: UnpauseUpdateSubscriptionHandler,
    private readonly emailHandler: EmailHandler,
  ) {}

  async activate(context: PauseContext): Promise<SubscriptionDetails> {
    this.renewalDateHandler
      .setNext(this.pauseSubscriptionHandler)
      .setNext(this.updateSubscriptionHandler)
      .setNext(this.cancelScheduledClassHandler)
      .setNext(this.revokeDoorAccessHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    const finalContext = await this.renewalDateHandler.handle(context);
    return finalContext.subscriptionDetails;
  }

  async manualEndPause(context: PauseContext): Promise<SubscriptionDetails> {
    this.unpauseSubscriptionHandler
      .setNext(this.unpauseRenewalDateHandler)
      .setNext(this.unpauseUpdateSubscriptionHandler)
      .setNext(this.allowDoorAccessHandler)
      .setNext(this.unpauseAnalyticsHandler)
      .setNext(this.emailHandler);

    const finalContext = await this.unpauseSubscriptionHandler.handle(context);

    return finalContext.subscriptionDetails;
  }
}

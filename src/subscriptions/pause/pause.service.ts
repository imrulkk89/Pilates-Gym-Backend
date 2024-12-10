import { Injectable } from '@nestjs/common';
import { formatISO } from 'date-fns';
import { PauseActivationStrategy, PauseType } from '../types/pauseType';
import { PauseSubscriptionDto } from '../dto/pause-subscription.dto';
import { PauseContext } from './handler/context/pause-context';
import { PauseRepository } from './repository/pause.repository';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { RenewalDateHandler } from './handler/renewal-date.handler';
import { SubscriptionDetails } from '../types/subscription';
import { PauseSubscriptionHandler } from './handler/pause-subscription.handler';
import { AnalyticsHandler } from './handler/analytics.handler';
import { UpdateSubscriptionHandler } from './handler/update-subscription.handler';
import { RevokeDoorAccessHandler } from './handler/revoke-door-access.handler';
import { CancelScheduledClassHandler } from './handler/cancel-scheduled-class.handler';
import { UnpauseSubscriptionHandler } from './handler/unpause-subscription.handler';
import { UnpauseRenewalDateHandler } from './handler/unpause-renewal-date.handler';
import { AllowDoorAccessHandler } from './handler/allow-door-access.handler';
import { UnpauseAnalyticsHandler } from './handler/unpause-analytics.handler';
import { UnpauseUpdateSubscriptionHandler } from './handler/unpause-update-subscription.handler';
import { EmailHandler } from './handler/email.handler';
import { InstantPauseStrategy } from './strategy/instant-pause.strategy';
import { ScheduledPauseStrategy } from './strategy/scheduled-pause.strategy';
import { ScheduledPauseUpdateSubscriptionHandler } from './handler/schedule-pause-update-subscription.handler';

@Injectable()
export class PauseService {
  private strategies: { [key in PauseType]: PauseActivationStrategy };

  constructor(
    private readonly pauseRepository: PauseRepository,
    private readonly chargebeeService: ChargebeeService,
    private readonly renewalDateHandler: RenewalDateHandler,
    private readonly pauseSubscriptionHandler: PauseSubscriptionHandler,
    private readonly revokeDoorAccessHandler: RevokeDoorAccessHandler,
    private readonly updateSubscriptionHandler: UpdateSubscriptionHandler,
    private readonly cancelScheduledClassHandler: CancelScheduledClassHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly unpauseSubscriptionHandler: UnpauseSubscriptionHandler,
    private readonly unpauseRenewalDateHandler: UnpauseRenewalDateHandler,
    private readonly allowDoorAccessHandler: AllowDoorAccessHandler,
    private readonly unpauseAnalyticsHandler: UnpauseAnalyticsHandler,
    private readonly unpauseUpdateSubscriptionHandler: UnpauseUpdateSubscriptionHandler,
    private readonly emailHandler: EmailHandler,
    private readonly schedulePauseUpdateHandler: ScheduledPauseUpdateSubscriptionHandler,
  ) {
    this.strategies = {
      [PauseType.INSTANT]: new InstantPauseStrategy(
        renewalDateHandler,
        pauseSubscriptionHandler,
        updateSubscriptionHandler,
        cancelScheduledClassHandler,
        revokeDoorAccessHandler,
        analyticsHandler,
        emailHandler,
      ),
      [PauseType.SCHEDULED]: new ScheduledPauseStrategy(
        pauseSubscriptionHandler,
        schedulePauseUpdateHandler,
        cancelScheduledClassHandler,
        analyticsHandler,
        emailHandler,
      ),
    };
  }

  protected async getUserInfo(
    userId: string,
  ): Promise<[SubscriptionDetails, ChargebeeSubscription]> {
    const subscriptionDetails: SubscriptionDetails =
      await this.pauseRepository.getSubscription(userId);

    const chargebeeSubscription: ChargebeeSubscription =
      await this.chargebeeService.getSubscriptionForCustomer(
        subscriptionDetails.user.chargebee_id,
      );

    return [subscriptionDetails, chargebeeSubscription];
  }

  async activatePause(
    userId: string,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<SubscriptionDetails> {
    const [subscriptionDetails, chargebeeSubscription] =
      await this.getUserInfo(userId);

    const context = new PauseContext(
      pauseInfo,
      subscriptionDetails,
      chargebeeSubscription,
    );

    const strategy = this.strategies[pauseInfo.pause_type];
    return strategy.activate(context);
  }

  async endPause(userId: string): Promise<SubscriptionDetails> {
    const [subscriptionDetails, chargebeeSubscription] =
      await this.getUserInfo(userId);

    const pauseInfo: PauseSubscriptionDto = {
      pause_type:
        PauseType[subscriptionDetails.pause_type as keyof typeof PauseType],
      pause_date: formatISO(subscriptionDetails.pause_date),
      resume_date: formatISO(subscriptionDetails.resume_date),
    };

    const context = new PauseContext(
      pauseInfo,
      subscriptionDetails,
      chargebeeSubscription,
    );

    this.unpauseSubscriptionHandler
      .setNext(this.unpauseRenewalDateHandler)
      .setNext(this.unpauseUpdateSubscriptionHandler)
      .setNext(this.allowDoorAccessHandler)
      .setNext(this.unpauseAnalyticsHandler)
      .setNext(this.emailHandler);

    const finalContext = await this.unpauseSubscriptionHandler.handle(context);

    return finalContext.subscriptionDetails;
  }

  async resolvePauseWebhook(userEmail: string): Promise<void> {
    const subscriptionDetails: SubscriptionDetails =
      await this.pauseRepository.getSubscriptionByEmail(userEmail);

    if (subscriptionDetails.pause_type === PauseType.INSTANT)
      return; /* Presumably 'instant pause' and 'scheduled pause' activation time webhook are same.
                That's why we need to ignore that webhook for 'instant pause' */

    const chargebeeSubscription: ChargebeeSubscription =
      await this.chargebeeService.getSubscriptionForCustomer(
        subscriptionDetails.user.chargebee_id,
      );

    const pauseInfo: PauseSubscriptionDto = {
      pause_type: PauseType.INSTANT, // scheduled pause will turn into an active/instant pause when scheduled pause webhook hits
      pause_date: formatISO(subscriptionDetails.pause_date),
      resume_date: formatISO(subscriptionDetails.resume_date),
    };

    const context = new PauseContext(
      pauseInfo,
      subscriptionDetails,
      chargebeeSubscription,
    );

    this.unpauseSubscriptionHandler
      .setNext(this.renewalDateHandler)
      .setNext(this.pauseSubscriptionHandler)
      .setNext(this.updateSubscriptionHandler)
      .setNext(this.revokeDoorAccessHandler)
      .setNext(this.analyticsHandler);

    await this.unpauseSubscriptionHandler.handle(context);
  }
}

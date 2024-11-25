import { Injectable } from '@nestjs/common';
import { PauseType } from '../types/pauseType';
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
import { formatISO } from 'date-fns';

@Injectable()
export class PauseService {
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
  ) {}

  async activatePause(
    userId: string,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<SubscriptionDetails> {
    const subscriptionDetails: SubscriptionDetails =
      await this.pauseRepository.getSubscription(userId);

    const chargebeeSubscription: ChargebeeSubscription =
      await this.chargebeeService.getSubscriptionForCustomer(
        subscriptionDetails.user.chargebee_id,
      );

    const context = new PauseContext(
      pauseInfo,
      subscriptionDetails,
      chargebeeSubscription,
    );

    this.renewalDateHandler
      .setNext(this.pauseSubscriptionHandler)
      .setNext(this.updateSubscriptionHandler)
      .setNext(this.cancelScheduledClassHandler)
      .setNext(this.revokeDoorAccessHandler)
      .setNext(this.analyticsHandler);

    const finalContext = await this.renewalDateHandler.handle(context);

    return finalContext.subscriptionDetails;
  }

  async endPause(userId: string): Promise<SubscriptionDetails> {
    const subscriptionDetails: SubscriptionDetails =
      await this.pauseRepository.getSubscription(userId);

    const chargebeeSubscription: ChargebeeSubscription =
      await this.chargebeeService.getSubscriptionForCustomer(
        subscriptionDetails.user.chargebee_id,
      );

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
      .setNext(this.unpauseAnalyticsHandler);

    const finalContext = await this.unpauseSubscriptionHandler.handle(context);

    return finalContext.subscriptionDetails;
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { formatISO } from 'date-fns';
import { PauseActionStrategy, PauseType } from '../types/pauseType';
import { PauseSubscriptionDto } from '../dto/pause-subscription.dto';
import { PauseContext } from './handler/context/pause-context';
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
import { ScheduledUnPauseUpdateSubscriptionHandler } from './handler/schedule-unpause-update-subscription.handler';
import { InvoiceService } from 'src/invoice/invoice.service';
import { PaymentOutstandingEmailHandler } from './handler/payment-outstanding-email.handler';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from '../repository/subscription.repository.interface';
import { ScheduledPauseAdjustDateHandler } from './handler/schedule-pause-adjust-date.handler';
import { WebhookPauseAdjustDateHandler } from './handler/webhook-pause-adjust-date.handler';

@Injectable()
export class PauseService {
  private strategies: { [key in PauseType]: PauseActionStrategy };

  constructor(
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
    private readonly scheduledUnpauseUpdateSubscriptionHandler: ScheduledUnPauseUpdateSubscriptionHandler,
    private readonly emailHandler: EmailHandler,
    private readonly schedulePauseUpdateHandler: ScheduledPauseUpdateSubscriptionHandler,
    private readonly invoiceService: InvoiceService,
    private readonly paymentOutstandingEmailHandler: PaymentOutstandingEmailHandler,
    private readonly scheduledPauseAdjustDateHandler: ScheduledPauseAdjustDateHandler,
    private readonly webhookPauseAdjustDateHandler: WebhookPauseAdjustDateHandler,
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
  ) {
    this.strategies = {
      [PauseType.INSTANT]: new InstantPauseStrategy(
        renewalDateHandler,
        pauseSubscriptionHandler,
        updateSubscriptionHandler,
        cancelScheduledClassHandler,
        revokeDoorAccessHandler,
        analyticsHandler,
        unpauseSubscriptionHandler,
        unpauseRenewalDateHandler,
        allowDoorAccessHandler,
        unpauseAnalyticsHandler,
        unpauseUpdateSubscriptionHandler,
        emailHandler,
      ),
      [PauseType.SCHEDULED]: new ScheduledPauseStrategy(
        pauseSubscriptionHandler,
        schedulePauseUpdateHandler,
        cancelScheduledClassHandler,
        analyticsHandler,
        unpauseSubscriptionHandler,
        scheduledUnpauseUpdateSubscriptionHandler,
        scheduledPauseAdjustDateHandler,
        emailHandler,
      ),
    };
  }

  protected async getSubscriptionInfoByUserId(
    userId: string,
  ): Promise<[SubscriptionDetails, ChargebeeSubscription]> {
    const subscriptionDetails: SubscriptionDetails =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          studio: true,
          user: { include: { country: { include: { door_access_provider: true } } } },
          chargebee: { include: { item_details: true } },
          coupon_details: true,
        },
      });

    const chargebeeSubscription: ChargebeeSubscription =
      await this.chargebeeService.getSubscriptionForCustomer(
        subscriptionDetails.user.chargebee_id,
      );

    return [subscriptionDetails, chargebeeSubscription];
  }

  protected async getSubscriptionInfoByChargebeeId(
    subscriptionId: string,
  ): Promise<[SubscriptionDetails, ChargebeeSubscription]> {
    const subscriptionDetails: SubscriptionDetails =
      await this.subscriptionRepository.getSubscriptionByChargebeeId(
        subscriptionId,
        {
          include: {
            studio: true,
            user: { include: { country: { include: { door_access_provider: true } } } },
            chargebee: { include: { item_details: true } },
            coupon_details: true,
          },
        },
      );

    const chargebeeSubscription: ChargebeeSubscription =
      await this.chargebeeService.getSubscriptionById(subscriptionId);

    return [subscriptionDetails, chargebeeSubscription];
  }

  async activatePause(
    userId: string,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<SubscriptionDetails> {
    const [subscriptionDetails, chargebeeSubscription] =
      await this.getSubscriptionInfoByUserId(userId);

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
      await this.getSubscriptionInfoByUserId(userId);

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

    const strategy = this.strategies[pauseInfo.pause_type];

    return strategy.manualEndPause(context);
  }

  async endPauseForDeleteOrCancel(
    userId: string,
  ): Promise<SubscriptionDetails> {
    const [subscriptionDetails, chargebeeSubscription] =
      await this.getSubscriptionInfoByUserId(userId);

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
      .setNext(this.unpauseUpdateSubscriptionHandler)
      .setNext(this.analyticsHandler);

    const finalContext = await this.unpauseSubscriptionHandler.handle(context);

    return finalContext.subscriptionDetails;
  }

  async resolvePauseWebhook(subscriptionChargebeeId: string): Promise<any> {
    const [subscriptionDetails, chargebeeSubscription] =
      await this.getSubscriptionInfoByChargebeeId(subscriptionChargebeeId);

    if (!subscriptionDetails || !chargebeeSubscription) {
      return;
    }

    if (subscriptionDetails.pause_type === PauseType.INSTANT) {
      return;
    }

    const pauseInfo: PauseSubscriptionDto = {
      pause_type: PauseType.INSTANT, // scheduled pause will turn into an active/instant pause after 'scheduled pause start' webhook hits
      pause_date: formatISO(subscriptionDetails.pause_date),
      resume_date: formatISO(subscriptionDetails.resume_date),
    };

    const context = new PauseContext(
      pauseInfo,
      subscriptionDetails,
      chargebeeSubscription,
    );

    const allPendingTransactions =
      await this.invoiceService.findAllPendingTransactions(
        subscriptionDetails.user_id,
      );

    if (allPendingTransactions.length > 0) {
      const invoiceOverdueHandler = new UnpauseSubscriptionHandler(
        this.chargebeeService,
      );

      invoiceOverdueHandler
        .setNext(this.scheduledUnpauseUpdateSubscriptionHandler)
        .setNext(this.paymentOutstandingEmailHandler);

      return await invoiceOverdueHandler.handle(context);
    }

    const scheduledPauseStartHandler = new UnpauseSubscriptionHandler(
      this.chargebeeService,
    );

    scheduledPauseStartHandler
      .setNext(this.renewalDateHandler)
      .setNext(this.pauseSubscriptionHandler)
      .setNext(this.webhookPauseAdjustDateHandler)
      .setNext(this.updateSubscriptionHandler)
      .setNext(this.revokeDoorAccessHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    return await scheduledPauseStartHandler.handle(context);
  }

  async resolveSubscriptionResumeWebhook(
    subscriptionChargebeeId: string,
  ): Promise<void> {
    const [subscriptionDetails, chargebeeSubscription] =
      await this.getSubscriptionInfoByChargebeeId(subscriptionChargebeeId);

    if (!subscriptionDetails || !chargebeeSubscription) return;

    if (subscriptionDetails.pause_type === PauseType.SCHEDULED) return;

    const pauseInfo: PauseSubscriptionDto = {
      pause_type: PauseType.INSTANT, // When 'resume subscription' webhook hits it will be an instant pause, since scheduled pauses are converted to instant when they activate
      pause_date: formatISO(subscriptionDetails.pause_date),
      resume_date: formatISO(subscriptionDetails.resume_date),
    };

    const context = new PauseContext(
      pauseInfo,
      subscriptionDetails,
      chargebeeSubscription,
    );

    this.scheduledUnpauseUpdateSubscriptionHandler
      .setNext(this.allowDoorAccessHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    await this.scheduledUnpauseUpdateSubscriptionHandler.handle(context);
  }
}

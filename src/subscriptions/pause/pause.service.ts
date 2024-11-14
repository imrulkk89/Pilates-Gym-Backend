import { Injectable } from '@nestjs/common';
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
      .setNext(this.revokeDoorAccessHandler);

    if (!pauseInfo.is_admin_action) {
      this.renewalDateHandler.setNext(this.analyticsHandler);
    }

    const finalContext = await this.renewalDateHandler.handle(context);

    return finalContext.subscriptionDetails;
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from '../repository/subscription.repository.interface';
import {
  SubscriptionDetails,
  UpgradeActionStrategy,
  UpgradeType,
} from '../types/subscription';
import { UpgradeContext } from './handler/context/upgrade-context';
import { InstantSubscriptionUpgradeStrategy } from './strategy/instant-upgrade.strategy';
import { ScheduledSubscriptionUpgradeStrategy } from './strategy/scheduled-upgrade.strategy';
import { UpgradeSubscriptionDto } from '../dto/upgrade-subscription.dto';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';
import { SubscriptionsService } from '../subscriptions.service';
import { ScheduledUpgradeChargebeeHandler } from './handler/scheduled-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from './handler/scheduled-upgrade-database.handler';

@Injectable()
export class UpgradeService {
  private readonly strategies: { [key in UpgradeType]: UpgradeActionStrategy };

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly chargebeeService: ChargebeeService,
    private readonly scheduleUpgradeChargebeeHandler: ScheduledUpgradeChargebeeHandler,
    private readonly scheduledUpgradeDatabaseHandler: ScheduledUpgradeDatabaseHandler,
  ) {
    this.strategies = {
      [UpgradeType.INSTANT]: new InstantSubscriptionUpgradeStrategy(),
      [UpgradeType.SCHEDULED]: new ScheduledSubscriptionUpgradeStrategy(
        scheduleUpgradeChargebeeHandler,
        scheduledUpgradeDatabaseHandler,
      ),
    };
  }

  protected async getSubscriptionInfoByUserId(
    userId: string,
  ): Promise<[SubscriptionResponseDto, ChargebeeSubscription]> {
    const userSubscription: SubscriptionResponseDto =
      await this.subscriptionsService.findByUserId(userId);

    const chargebeeSubscription: ChargebeeSubscription =
      await this.chargebeeService.getSubscriptionForCustomer(
        userSubscription.user.chargebee_id,
      );

    return [userSubscription, chargebeeSubscription];
  }

  async upgradeSubscription(
    userId: string,
    subscriptionData: UpgradeSubscriptionDto,
  ): Promise<SubscriptionDetails> {
    const [userSubscription, chargebeeDetails] =
      await this.getSubscriptionInfoByUserId(userId);

    const context = new UpgradeContext(
      subscriptionData,
      userSubscription,
      chargebeeDetails,
    );

    const strategy = this.strategies[subscriptionData.upgrade_type];
    return strategy.upgrade(context);
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import {
  SubscriptionRepositoryInterface,
  SUBSCRIPTION_REPOSITORY_INTERFACE,
} from '../repository/subscription.repository.interface';
import { UpgradeActionStrategy, PlanUpdateType } from '../types/subscription';
import { UpgradeContext } from './handler/context/upgrade-context';
import { InstantSubscriptionUpgradeStrategy } from './strategy/instant-upgrade.strategy';
import { ScheduledSubscriptionUpgradeStrategy } from './strategy/scheduled-upgrade.strategy';
import { UpdateSubscriptionDto } from '../dto/update-subscription.dto';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from '../dto/response/subscription-response.dto';
import { SubscriptionsService } from '../subscriptions.service';
import { ScheduledUpgradeChargebeeHandler } from './handler/scheduled-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from './handler/scheduled-upgrade-database.handler';
import { InstantUpgradeChargebeeHandler } from './handler/instant-upgrade-chargebee.handler';
import { UpdateDatabaseHandler } from './handler/update-database.handler';
import { CreditUpgradeHandler } from './handler/credit-upgrade.handler';
import { InstantUpgradeRenewalDateHandler } from './handler/instant-upgrade-renewal-date.handler';

@Injectable()
export class UpgradeService {
  private readonly strategies: {
    [key in PlanUpdateType]: UpgradeActionStrategy;
  };

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly chargebeeService: ChargebeeService,
    private readonly scheduleUpgradeChargebeeHandler: ScheduledUpgradeChargebeeHandler,
    private readonly scheduledUpgradeDatabaseHandler: ScheduledUpgradeDatabaseHandler,
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
    private readonly instantUpgradeRenewalDateHandler: InstantUpgradeRenewalDateHandler,
    private readonly creditUpgradeHandler: CreditUpgradeHandler,
    private readonly updateDatabaseHandler: UpdateDatabaseHandler,
  ) {
    this.strategies = {
      [PlanUpdateType.INSTANT]: new InstantSubscriptionUpgradeStrategy(
        instantUpgradeChargebeeHandler,
        instantUpgradeRenewalDateHandler,
        creditUpgradeHandler,
        updateDatabaseHandler,
      ),
      [PlanUpdateType.SCHEDULED]: new ScheduledSubscriptionUpgradeStrategy(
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
    subscriptionData: UpdateSubscriptionDto,
  ): Promise<SubscriptionResponseDto> {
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

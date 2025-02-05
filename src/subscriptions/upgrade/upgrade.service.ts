import { Inject, Injectable } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import {
  SubscriptionRespositoryInterface,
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

@Injectable()
export class UpgradeService {
  private readonly strategies: { [key in UpgradeType]: UpgradeActionStrategy };

  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRespositoryInterface,
    private readonly chargebeeService: ChargebeeService,
  ) {
    this.strategies = {
      [UpgradeType.INSTANT]: new InstantSubscriptionUpgradeStrategy(),
      [UpgradeType.SCHEDULED]: new ScheduledSubscriptionUpgradeStrategy(),
    };
  }

  protected async getSubscriptionInfoByUserId(
    userId: string,
  ): Promise<[SubscriptionDetails, ChargebeeSubscription]> {
    const userSubscription: SubscriptionDetails =
      await this.subscriptionRepository.getSubscriptionByUserId(userId, {
        include: {
          studio: true,
          user: { include: { country: true } },
          chargebee: { include: { item_details: true } },
          coupon_details: true,
          scheduled_changes: true,
        },
      });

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

import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeSubscriptionDto } from 'src/subscriptions/dto/upgrade-subscription.dto';

export class UpgradeContext {
  subscriptionUpgradeInfo: UpgradeSubscriptionDto;
  userSubscription: SubscriptionResponseDto;
  chargebeeSubscription: ChargebeeSubscription;

  constructor(
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
    userSubscription: SubscriptionResponseDto,
    chargebeeSubscription: ChargebeeSubscription,
  ) {
    this.subscriptionUpgradeInfo = subscriptionUpgradeInfo;
    this.userSubscription = userSubscription;
    this.chargebeeSubscription = chargebeeSubscription;
  }
}

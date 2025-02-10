import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpdateSubscriptionDto } from 'src/subscriptions/dto/update-subscription.dto';

export class UpgradeContext {
  subscriptionUpgradeInfo: UpdateSubscriptionDto;
  userSubscription: SubscriptionResponseDto;
  chargebeeSubscription: ChargebeeSubscription;

  constructor(
    subscriptionUpgradeInfo: UpdateSubscriptionDto,
    userSubscription: SubscriptionResponseDto,
    chargebeeSubscription: ChargebeeSubscription,
  ) {
    this.subscriptionUpgradeInfo = subscriptionUpgradeInfo;
    this.userSubscription = userSubscription;
    this.chargebeeSubscription = chargebeeSubscription;
  }
}

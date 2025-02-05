import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { UpgradeSubscriptionDto } from 'src/subscriptions/dto/upgrade-subscription.dto';
import { SubscriptionUpgradeDetails } from 'src/subscriptions/types/subscription';

export class UpgradeContext {
  subscriptionUpgradeInfo: UpgradeSubscriptionDto;
  userSubscription: SubscriptionUpgradeDetails;
  chargebeeSubscription: ChargebeeSubscription;

  constructor(
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
    userSubscription: SubscriptionUpgradeDetails,
    chargebeeSubscription: ChargebeeSubscription,
  ) {
    this.subscriptionUpgradeInfo = subscriptionUpgradeInfo;
    this.userSubscription = userSubscription;
    this.chargebeeSubscription = chargebeeSubscription;
  }
}

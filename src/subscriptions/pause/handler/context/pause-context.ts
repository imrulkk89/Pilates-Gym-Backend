import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';

export class PauseContext {
  pauseInfo: PauseSubscriptionDto;
  subscriptionDetails: SubscriptionDetails;
  chargebeeSubscription: ChargebeeSubscription;

  constructor(
    pauseInfo: PauseSubscriptionDto,
    subscriptionDetails: SubscriptionDetails,
    chargebeeSubscription: ChargebeeSubscription,
  ) {
    this.pauseInfo = pauseInfo;
    this.subscriptionDetails = subscriptionDetails;
    this.chargebeeSubscription = chargebeeSubscription;
  }
}

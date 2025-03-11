import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { Invoice as ChargebeeInvoice } from 'chargebee-typescript/lib/resources/invoice';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeSubscriptionDto } from 'src/subscriptions/dto/upgrade-subscription.dto';

export class UpgradeContext {
  subscriptionUpgradeInfo: UpgradeSubscriptionDto;
  userSubscription: SubscriptionResponseDto;
  chargebeeSubscription: ChargebeeSubscription;
  chargebeeInvoice: ChargebeeInvoice;

  constructor(
    subscriptionUpgradeInfo: UpgradeSubscriptionDto,
    userSubscription: SubscriptionResponseDto,
    chargebeeSubscription: ChargebeeSubscription,
    chargebeeInvoice?: ChargebeeInvoice,
  ) {
    this.subscriptionUpgradeInfo = subscriptionUpgradeInfo;
    this.userSubscription = userSubscription;
    this.chargebeeSubscription = chargebeeSubscription;
    this.chargebeeInvoice = chargebeeInvoice;
  }
}

import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../handler/context/upgrade-context';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';

export class InstantSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    return context.userSubscription;
  }
}

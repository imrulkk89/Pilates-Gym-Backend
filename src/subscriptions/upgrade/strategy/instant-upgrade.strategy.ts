import { Subscription } from '@prisma/client';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../handler/context/upgrade-context';

export class InstantSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  async upgrade(context: UpgradeContext): Promise<Subscription> {
    return context.userSubscription;
  }
}

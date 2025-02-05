import { Subscription } from '@prisma/client';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../handler/context/upgrade-context';

export class ScheduledSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  async upgrade(context: UpgradeContext): Promise<Subscription> {
    return context.userSubscription;
  }
}

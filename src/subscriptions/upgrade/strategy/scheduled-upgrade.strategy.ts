import { Subscription } from '@prisma/client';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../handler/context/upgrade-context';
import { ScheduledUpgradeChargebeeHandler } from '../handler/scheduled-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from '../handler/scheduled-upgrade-database.handler';

export class ScheduledSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly scheduledUpgradeChargebeeHandler: ScheduledUpgradeChargebeeHandler,
    private readonly scheduleUpgradeDatabaseHandler: ScheduledUpgradeDatabaseHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<Subscription> {
    this.scheduledUpgradeChargebeeHandler.setNext(
      this.scheduleUpgradeDatabaseHandler,
    );
    const finalContext =
      await this.scheduledUpgradeChargebeeHandler.execute(context);
    return finalContext.userSubscription;
  }
}

import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { ScheduledAnnualUpgradeChargebeeHandler } from '../../handler/scheduled-annual-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from '../../handler/scheduled-upgrade-database.handler';

export class ScheduledAnnualSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly scheduledAnnualUpgradeChargebeeHandler: ScheduledAnnualUpgradeChargebeeHandler,
    private readonly scheduleUpgradeDatabaseHandler: ScheduledUpgradeDatabaseHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.scheduledAnnualUpgradeChargebeeHandler.setNext(
      this.scheduleUpgradeDatabaseHandler,
    );
    const finalContext =
      await this.scheduledAnnualUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

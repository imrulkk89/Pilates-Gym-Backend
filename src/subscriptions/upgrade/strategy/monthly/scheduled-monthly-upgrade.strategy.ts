import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { ScheduledUpgradeChargebeeHandler } from '../../handler/scheduled-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from '../../handler/scheduled-upgrade-database.handler';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { EmailHandler } from '../../handler/email.handler';
import { AnalyticsHandler } from '../../handler/analytics.handler';
import { AllowDoorAccessHandler } from '../../handler/allow-door-access.handler';

export class ScheduledMonthlySubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly scheduledUpgradeChargebeeHandler: ScheduledUpgradeChargebeeHandler,
    private readonly scheduleUpgradeDatabaseHandler: ScheduledUpgradeDatabaseHandler,
    private readonly emailHandler: EmailHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly allowDoorAccessHandler: AllowDoorAccessHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.scheduledUpgradeChargebeeHandler
      .setNext(this.scheduleUpgradeDatabaseHandler)
      .setNext(this.allowDoorAccessHandler)
      .setNext(this.emailHandler)
      .setNext(this.analyticsHandler);

    const finalContext =
      await this.scheduledUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

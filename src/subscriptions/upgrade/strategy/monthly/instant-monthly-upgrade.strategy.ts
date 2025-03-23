import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpdateDatabaseHandler } from '../../handler/update-database.handler';
import { InstantUpgradeChargebeeHandler } from '../../handler/instant-upgrade-chargebee.handler';
import { CreditUpgradeHandler } from '../../handler/credit-upgrade.handler';
import { InstantUpgradeRenewalDateHandler } from '../../handler/instant-upgrade-renewal-date.handler';
import { AnalyticsHandler } from '../../handler/analytics.handler';
import { AllowDoorAccessHandler } from '../../handler/allow-door-access.handler';
import { EmailHandler } from '../../handler/email.handler';

export class InstantMonthlySubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
    private readonly instantUpgradeRenewalDateHandler: InstantUpgradeRenewalDateHandler,
    private readonly creditUpgradeHandler: CreditUpgradeHandler,
    private readonly updateDatabaseHandler: UpdateDatabaseHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly allowDoorAccessHandler: AllowDoorAccessHandler,
    private readonly emailHandler: EmailHandler,
  ) {}
  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.instantUpgradeChargebeeHandler
      .setNext(this.instantUpgradeRenewalDateHandler)
      .setNext(this.creditUpgradeHandler)
      .setNext(this.updateDatabaseHandler)
      .setNext(this.allowDoorAccessHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    const finalContext =
      await this.instantUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

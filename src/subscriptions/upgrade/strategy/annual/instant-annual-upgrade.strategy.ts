import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { InstantAnnualUpgradeChargebeeHandler } from '../../handler/instant-annual-upgrade-chargebee.handler';
import { InstantUpgradeRenewalDateHandler } from '../../handler/instant-upgrade-renewal-date.handler';
import { AnnualSubscriptionCreditUpgradeHandler } from '../../handler/annual-subscription-credit-upgrade.handler';
import { UpdateDatabaseHandler } from '../../handler/update-database.handler';
import { AnnualSubscriptionCreditRenewHandler } from '../../handler/annual-subscription-credit-renew.handler';

export class InstantAnnualSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly instantAnnualUpgradeChargebeeHandler: InstantAnnualUpgradeChargebeeHandler,
    private readonly instantUpgradeRenewalDateHandler: InstantUpgradeRenewalDateHandler,
    private readonly annualSubscriptionCreditUpgradeHandler: AnnualSubscriptionCreditUpgradeHandler,
    private readonly updateDatabaseHandler: UpdateDatabaseHandler,
    private readonly annualSubscriptionCreditRenewHandler: AnnualSubscriptionCreditRenewHandler,
  ) {}
  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.instantAnnualUpgradeChargebeeHandler
      .setNext(this.instantUpgradeRenewalDateHandler)
      .setNext(this.annualSubscriptionCreditUpgradeHandler)
      .setNext(this.updateDatabaseHandler)
      .setNext(this.annualSubscriptionCreditRenewHandler);

    const finalContext =
      await this.instantAnnualUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

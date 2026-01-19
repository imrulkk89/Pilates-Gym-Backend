import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { AllAccessHandler } from '../../handler/all-access.handler';
import { AnalyticsHandler } from '../../handler/analytics.handler';
import { AnnualSubscriptionCreditRenewHandler } from '../../handler/annual-subscription-credit-renew.handler';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { CouponDatabaseHandler } from '../../handler/coupon-database.handler';
import { CreditUpgradeHandler } from '../../handler/credit-upgrade.handler';
import { EmailHandler } from '../../handler/email.handler';
import { EstimateChargeHandler } from '../../handler/estimate-charge.handler';
import { InstantAnnualUpgradeChargebeeHandler } from '../../handler/instant-annual-upgrade-chargebee.handler';
import { InstantUpgradeRenewalDateHandler } from '../../handler/instant-upgrade-renewal-date.handler';
import { UpdateDatabaseHandler } from '../../handler/update-database.handler';

export class InstantAnnualSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly instantAnnualUpgradeChargebeeHandler: InstantAnnualUpgradeChargebeeHandler,
    private readonly instantUpgradeRenewalDateHandler: InstantUpgradeRenewalDateHandler,
    private readonly creditUpgradeHandler: CreditUpgradeHandler,
    private readonly updateDatabaseHandler: UpdateDatabaseHandler,
    private readonly annualSubscriptionCreditRenewHandler: AnnualSubscriptionCreditRenewHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly emailHandler: EmailHandler,
    private readonly allAccessHandler: AllAccessHandler,
    private readonly estimateChargeHandler: EstimateChargeHandler,
    private readonly couponDatabaseHandler: CouponDatabaseHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.instantAnnualUpgradeChargebeeHandler
      .setNext(this.instantUpgradeRenewalDateHandler)
      .setNext(this.creditUpgradeHandler)
      .setNext(this.updateDatabaseHandler)
      .setNext(this.couponDatabaseHandler)
      .setNext(this.estimateChargeHandler)
      .setNext(this.annualSubscriptionCreditRenewHandler)
      .setNext(this.allAccessHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    const finalContext =
      await this.instantAnnualUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

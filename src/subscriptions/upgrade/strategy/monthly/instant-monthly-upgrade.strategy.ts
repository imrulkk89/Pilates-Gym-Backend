import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { AllAccessHandler } from '../../handler/all-access.handler';
import { AnalyticsHandler } from '../../handler/analytics.handler';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { CouponDatabaseHandler } from '../../handler/coupon-database.handler';
import { CreditUpgradeHandler } from '../../handler/credit-upgrade.handler';
import { EmailHandler } from '../../handler/email.handler';
import { EstimateChargeHandler } from '../../handler/estimate-charge.handler';
import { InstantUpgradeChargebeeHandler } from '../../handler/instant-upgrade-chargebee.handler';
import { InstantUpgradeRenewalDateHandler } from '../../handler/instant-upgrade-renewal-date.handler';
import { UpdateDatabaseHandler } from '../../handler/update-database.handler';

export class InstantMonthlySubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
    private readonly instantUpgradeRenewalDateHandler: InstantUpgradeRenewalDateHandler,
    private readonly creditUpgradeHandler: CreditUpgradeHandler,
    private readonly updateDatabaseHandler: UpdateDatabaseHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly allAccessHandler: AllAccessHandler,
    private readonly emailHandler: EmailHandler,
    private readonly estimateChargeHandler: EstimateChargeHandler,
    private readonly couponDatabaseHandler: CouponDatabaseHandler,
  ) {}
  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.instantUpgradeChargebeeHandler
      .setNext(this.instantUpgradeRenewalDateHandler)
      .setNext(this.creditUpgradeHandler)
      .setNext(this.updateDatabaseHandler)
      .setNext(this.couponDatabaseHandler)
      .setNext(this.estimateChargeHandler)
      .setNext(this.allAccessHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler)
      

    const finalContext =
      await this.instantUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

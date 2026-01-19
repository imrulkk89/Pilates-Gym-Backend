import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { AnalyticsHandler } from '../../handler/analytics.handler';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { CouponDatabaseHandler } from '../../handler/coupon-database.handler';
import { EmailHandler } from '../../handler/email.handler';
import { EstimateChargeHandler } from '../../handler/estimate-charge.handler';
import { ScheduledAnnualUpgradeChargebeeHandler } from '../../handler/scheduled-annual-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from '../../handler/scheduled-upgrade-database.handler';

export class ScheduledAnnualSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly scheduledAnnualUpgradeChargebeeHandler: ScheduledAnnualUpgradeChargebeeHandler,
    private readonly scheduleUpgradeDatabaseHandler: ScheduledUpgradeDatabaseHandler,
    private readonly emailHandler: EmailHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly estimateChargeHandler: EstimateChargeHandler,
    private readonly couponDatabaseHandler: CouponDatabaseHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.scheduledAnnualUpgradeChargebeeHandler
      .setNext(this.scheduleUpgradeDatabaseHandler)
      .setNext(this.couponDatabaseHandler)
      .setNext(this.estimateChargeHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    const finalContext =
      await this.scheduledAnnualUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

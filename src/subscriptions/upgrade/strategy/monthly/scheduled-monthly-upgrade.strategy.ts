import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { AnalyticsHandler } from '../../handler/analytics.handler';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { CouponDatabaseHandler } from '../../handler/coupon-database.handler';
import { EmailHandler } from '../../handler/email.handler';
import { EstimateChargeHandler } from '../../handler/estimate-charge.handler';
import { ScheduledUpgradeChargebeeHandler } from '../../handler/scheduled-upgrade-chargebee.handler';
import { ScheduledUpgradeDatabaseHandler } from '../../handler/scheduled-upgrade-database.handler';

export class ScheduledMonthlySubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly scheduledUpgradeChargebeeHandler: ScheduledUpgradeChargebeeHandler,
    private readonly scheduleUpgradeDatabaseHandler: ScheduledUpgradeDatabaseHandler,
    private readonly emailHandler: EmailHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly estimateChargeHandler: EstimateChargeHandler,
    private readonly couponDatabaseHandler: CouponDatabaseHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.scheduledUpgradeChargebeeHandler
      .setNext(this.scheduleUpgradeDatabaseHandler)
      .setNext(this.couponDatabaseHandler)
      .setNext(this.estimateChargeHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    const finalContext =
      await this.scheduledUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { AnalyticsHandler } from '../../handler/analytics.handler';
import { AnnualSubscriptionCreditRenewHandler } from '../../handler/annual-subscription-credit-renew.handler';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { CouponDatabaseHandler } from '../../handler/coupon-database.handler';
import { EmailHandler } from '../../handler/email.handler';
import { EstimateChargeHandler } from '../../handler/estimate-charge.handler';
import { FutureSubscriptionDatabaseUpdateHandler } from '../../handler/future-subscription-database-update.handler';
import { InstantUpgradeChargebeeHandler } from '../../handler/instant-upgrade-chargebee.handler';

export class FutureAnnualUpgradeStrategy implements UpgradeActionStrategy {
  constructor(
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
    private readonly futureSubscriptionDatabaseUpdateHandler: FutureSubscriptionDatabaseUpdateHandler,
    private readonly annualSubscriptionCreditRenewHandler: AnnualSubscriptionCreditRenewHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly emailHandler: EmailHandler,
    private readonly estimateChargeHandler: EstimateChargeHandler,
    private readonly couponDatabaseHandler: CouponDatabaseHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.instantUpgradeChargebeeHandler
      .setNext(this.futureSubscriptionDatabaseUpdateHandler)
      .setNext(this.couponDatabaseHandler)
      .setNext(this.estimateChargeHandler)
      .setNext(this.annualSubscriptionCreditRenewHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    const finalContext =
      await this.instantUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

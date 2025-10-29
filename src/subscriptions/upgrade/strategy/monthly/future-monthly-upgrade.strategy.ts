import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { InstantUpgradeChargebeeHandler } from '../../handler/instant-upgrade-chargebee.handler';
import { FutureSubscriptionDatabaseUpdateHandler } from '../../handler/future-subscription-database-update.handler';
import { AnalyticsHandler } from '../../handler/analytics.handler';
import { EmailHandler } from '../../handler/email.handler';

export class FutureMonthlyUpgradeStrategy implements UpgradeActionStrategy {
  constructor(
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
    private readonly futureSubscriptionDatabaseUpdateHandler: FutureSubscriptionDatabaseUpdateHandler,
    private readonly analyticsHandler: AnalyticsHandler,
    private readonly emailHandler: EmailHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.instantUpgradeChargebeeHandler
      .setNext(this.futureSubscriptionDatabaseUpdateHandler)
      .setNext(this.analyticsHandler)
      .setNext(this.emailHandler);

    const finalContext =
      await this.instantUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../handler/context/upgrade-context';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { InstantUpgradeChargebeeHandler } from '../handler/instant-upgrade-chargebee.handler';
import { FutureSubscriptionDatabaseUpdateHandler } from '../handler/future-subscription-database-update.handler';

export class FutureUpgradeStrategy implements UpgradeActionStrategy {
  constructor(
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
    private readonly futureSubscriptionDatabaseUpdateHandler: FutureSubscriptionDatabaseUpdateHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.instantUpgradeChargebeeHandler.setNext(
      this.futureSubscriptionDatabaseUpdateHandler,
    );

    const finalContext =
      await this.instantUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

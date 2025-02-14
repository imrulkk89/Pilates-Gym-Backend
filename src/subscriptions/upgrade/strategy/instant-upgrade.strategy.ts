import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../handler/context/upgrade-context';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpdateDatabaseHandler } from '../handler/update-database.handler';
import { InstantUpgradeChargebeeHandler } from '../handler/instant-upgrade-chargebee.handler';
import { CreditUpgradeHandler } from '../handler/credit-upgrade.handler';

export class InstantSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
    private readonly creditUpgradeHandler: CreditUpgradeHandler,
    private readonly updateDatabaseHandler: UpdateDatabaseHandler,
  ) {}
  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    this.instantUpgradeChargebeeHandler
      .setNext(this.creditUpgradeHandler)
      .setNext(this.updateDatabaseHandler);

    const finalContext =
      await this.instantUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

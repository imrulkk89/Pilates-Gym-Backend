import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { UpgradeContext } from '../../handler/context/upgrade-context';
import { InstantUpgradeChargebeeHandler } from '../../handler/instant-upgrade-chargebee.handler';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';

export class InstantAnnualSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly instantUpgradeChargebeeHandler: InstantUpgradeChargebeeHandler,
  ) {}
  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    const finalContext =
      await this.instantUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

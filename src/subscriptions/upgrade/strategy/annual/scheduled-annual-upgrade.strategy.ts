import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { UpgradeActionStrategy } from 'src/subscriptions/types/subscription';
import { ScheduledUpgradeChargebeeHandler } from '../../handler/scheduled-upgrade-chargebee.handler';
import { UpgradeContext } from '../../handler/context/upgrade-context';

export class ScheduledAnnualSubscriptionUpgradeStrategy
  implements UpgradeActionStrategy
{
  constructor(
    private readonly ScheduledUpgradeChargebeeHandler: ScheduledUpgradeChargebeeHandler,
  ) {}

  async upgrade(context: UpgradeContext): Promise<SubscriptionResponseDto> {
    const finalContext =
      await this.ScheduledUpgradeChargebeeHandler.handle(context);
    return finalContext.userSubscription;
  }
}

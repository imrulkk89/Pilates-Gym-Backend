import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { ConfigService } from '@nestjs/config';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { toZonedTime } from 'date-fns-tz';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';
import { SubscriptionHelper } from 'src/helpers/subscription/subscription.helper';
import { format } from 'date-fns';
import { SocketLabsMethod } from 'src/socketlabs/types';
import { UserWithCountry } from 'src/users/types';

@Injectable()
export class EmailHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    readonly socketLabsService: SocketlabsService,
    readonly configService: ConfigService,
    readonly subscriptionHelper: SubscriptionHelper,
  ) {
    super();
  }

  @CatchWithSentry('Upgrade - Email error')
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo, userSubscription } = context;

    const emailFunction =
      this.subscriptionHelper.getUpgradeEmailTemplateMapping(
        subscriptionUpgradeInfo.upgrade_type,
      );

    const emailOptions: Record<string, any> = this.getEmailOptions(
      userSubscription,
      subscriptionUpgradeInfo.upgrade_type,
    );

    await (this.socketLabsService[emailFunction] as SocketLabsMethod)(
      userSubscription.user as unknown as UserWithCountry,
      emailOptions,
    );

    return context;
  }

  protected getEmailOptions(
    userSubscription: SubscriptionResponseDto,
    planUpdateType: PlanUpdateType,
  ): Record<string, any> {
    if (planUpdateType === PlanUpdateType.SCHEDULED) {
      const timezone = userSubscription.studio.timezone;
      const renewalDate = userSubscription.next_billing_date;
      const zonedPlanStartDate = toZonedTime(renewalDate, timezone);

      const scheduledPlan = userSubscription.scheduled_changes.find(
        (change) => change.old_item !== 'Roaming',
      );

      const scheduledPlanPeriod =
        scheduledPlan.chargebee_price.period_unit === 'month'
          ? 'Monthly'
          : 'Annual';

      this.subscriptionHelper.planId = scheduledPlan.new_item;

      return {
        new_plan_start_date: format(zonedPlanStartDate, 'dd LLL yyyy'),
        new_plan: this.subscriptionHelper.planLabel,
        plan_period: scheduledPlanPeriod,
        cta_link: `${this.configService.get('CLIENT_URL')}/manage-membership`,
      };
    }

    const planPeriod =
      userSubscription.billing_period === 'month' ? 'Monthly' : 'Annual';

    this.subscriptionHelper.planId = userSubscription.item;

    return {
      new_plan: this.subscriptionHelper.planLabel,
      plan_period: planPeriod,
      cta_link: `${this.configService.get('CLIENT_URL')}/manage-membership`,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { UpgradeContext } from './context/upgrade-context';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { ConfigService } from '@nestjs/config';
import { HelperService } from 'src/helpers/helper.service';
import {
  planLabel,
  planUpgradeEmailTemplateMapping,
} from 'src/subscriptions/helpers/index';
import { PlanUpdateType } from 'src/subscriptions/types/subscription';
import { SubscriptionResponseDto } from 'src/subscriptions/dto/response/subscription-response.dto';
import { toZonedTime } from 'date-fns-tz';
import { CatchWithSentry } from 'src/common/decorators/catch-with-sentry.decorator';

@Injectable()
export class EmailHandler extends BaseChainHandler<UpgradeContext> {
  constructor(
    readonly socketLabsService: SocketlabsService,
    readonly configService: ConfigService,
    readonly helperService: HelperService,
  ) {
    super();
  }

  @CatchWithSentry('Upgrade - Email error')
  async execute(context: UpgradeContext): Promise<UpgradeContext> {
    const { subscriptionUpgradeInfo, userSubscription } = context;

    const userEmail = userSubscription.user.email;

    const template =
      planUpgradeEmailTemplateMapping[
        subscriptionUpgradeInfo.upgrade_type as PlanUpdateType
      ];

    const options = {
      ...template,
      mergeData: {
        ...this.getEmailOptions(userSubscription),
      },
    };

    await this.socketLabsService.sendEmail(userEmail, options);

    return context;
  }

  protected getEmailOptions(userSubscription: SubscriptionResponseDto) {
    const timezone = userSubscription.studio.timezone;
    const renewalDate = userSubscription.next_billing_date;
    const zonedPlanStartDate = toZonedTime(renewalDate, timezone);

    const scheduledPlan = userSubscription.scheduled_changes.find(
      (change) => change.old_item !== 'Roaming',
    );

    return {
      member_first_name: userSubscription.user.first_name,
      scheduled_plan_start_date: zonedPlanStartDate,
      scheduled_plan_name: planLabel[scheduledPlan.new_item],
      plan_period: this.helperService.toTitleCase(
        scheduledPlan.chargebee_price.period_unit,
      ),
    };
  }
}

import { Injectable } from '@nestjs/common';
import { PauseContext } from './context/pause-context';
import { AnalyticsService } from 'src/segment/analytics.service';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import * as Sentry from '@sentry/nestjs';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { HelperService } from 'src/helpers/helper.service';
import { isSameDay } from 'date-fns';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

type AnalyticsOptions = {
  eventName: string;
  properties: any;
};

@Injectable()
export class AnalyticsHandler extends BaseChainHandler<PauseContext> {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly helperService: HelperService,
  ) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { pauseInfo, subscriptionDetails } = context;

    if (pauseInfo.is_admin_action) {
      return context;
    }

    const pauseAction = await this.getPauseAction(
      pauseInfo,
      subscriptionDetails,
    );

    const userId: string = subscriptionDetails.user_id;

    const analyticsData = this.getAnalyticsOptions(
      pauseAction,
      subscriptionDetails,
    );

    try {
      await this.analyticsService.track(
        analyticsData.eventName,
        { userId },
        analyticsData.properties,
      );

      // Update user-level membership status in Segment identify
      await this.analyticsService.identify(userId, {
        membership_status: subscriptionDetails.status,
      });
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
    }

    return context;
  }

  protected async getPauseAction(
    pauseInfo: PauseSubscriptionDto,
    subscriptionDetails: SubscriptionDetails,
  ): Promise<string> {
    const today = await this.helperService.getCurrentDate();

    if (isSameDay(subscriptionDetails.pause_date, today)) {
      return 'start';
    }

    if (subscriptionDetails.resume_date === null) {
      if (isSameDay(pauseInfo.resume_date, today)) return 'expired';

      return 'end';
    }

    return 'scheduled';
  }

  protected getAnalyticsOptions(
    action: string,
    subscriptionDetails: SubscriptionDetails,
  ): AnalyticsOptions {
    const isRoaming: boolean = !!subscriptionDetails.all_access;

    const commonProperties: any = {
      studio_id: subscriptionDetails.studio_id,
      studio: subscriptionDetails.studio.name,
      plan: subscriptionDetails.chargebee.name,
      plan_cadence: subscriptionDetails.billing_period,
      all_access: isRoaming,
      pause_date: subscriptionDetails.pause_date,
      resume_date: subscriptionDetails.resume_date,
      membership_end_date: subscriptionDetails.end_date,
      membership_start_date: subscriptionDetails.start_date,
      country: subscriptionDetails.user.country.name,
      region_code: subscriptionDetails.user.country.country_code,
      region: subscriptionDetails.user.country.name,
    };

    if (action === 'start') {
      return {
        eventName: 'PAUSE_SUB',
        properties: commonProperties,
      };
    }

    if (action === 'expired') {
      return {
        eventName: 'PAUSE_EXPIRES',
        properties: commonProperties,
      };
    }

    if (action === 'end') {
      return {
        eventName: 'END_PAUSE',
        properties: commonProperties,
      };
    }

    return {
      eventName: 'PAUSE_SCHEDULED',
      properties: commonProperties,
    };
  }
}

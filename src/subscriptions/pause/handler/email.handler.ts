import { Injectable } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { format, isAfter, isSameDay } from 'date-fns';
import { PauseContext } from './context/pause-context';
import { BaseChainHandler } from 'src/common/lib/chain/base-chain.handler';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import {
  pauseEndedEmail,
  pauseScheduledEmail,
  pauseStartEmail,
  scheduledPauseEndedEmail,
} from 'src/common/constants/email';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { ConfigService } from '@nestjs/config';
import { toZonedTime } from 'date-fns-tz';
import { HelperService } from 'src/helpers/helper.service';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

const emailTemplateMapping = {
  start: pauseStartEmail,
  end: pauseEndedEmail,
  scheduled: pauseScheduledEmail,
  end_scheduled: scheduledPauseEndedEmail,
};

@Injectable()
export class EmailHandler extends BaseChainHandler<PauseContext> {
  constructor(
    private readonly socketLabsService: SocketlabsService,
    private readonly configService: ConfigService,
    private readonly helperService: HelperService,
  ) {
    super();
  }

  async execute(context: PauseContext): Promise<PauseContext> {
    const { subscriptionDetails, pauseInfo } = context;

    const user = subscriptionDetails.user;

    const pauseAction = await this.getPauseAction(
      subscriptionDetails,
      pauseInfo,
    );

    const template = emailTemplateMapping[pauseAction];

    try {
      const options = {
        ...template,
        mergeData: {
          ...this.getEmailOptions(pauseAction, subscriptionDetails, pauseInfo),
        },
      };

      // We use the mergeData here to avoid having to zone/format dates again
      if (pauseAction === 'scheduled') {
        options.subject = options.mergeData.subject;
      }

      await this.socketLabsService.sendEmail(user.email, options);
    } catch (error) {
      console.log(error);
      Sentry.getCurrentScope()
        .setTransactionName('Pause - Email error')
        .captureException(error);
    }

    return context;
  }

  protected async getPauseAction(
    subscriptionDetails: SubscriptionDetails,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<string> {
    const today = await this.helperService.getCurrentDate();

    if (isSameDay(subscriptionDetails.pause_date, today)) {
      return 'start';
    }

    if (subscriptionDetails.resume_date === null) {
      if (isAfter(pauseInfo.pause_date, today)) return 'end_scheduled';

      return 'end';
    }

    return 'scheduled';
  }

  protected getEmailOptions(
    action: string,
    subscriptionDetails: SubscriptionDetails,
    pauseInfo: PauseSubscriptionDto,
  ) {
    const timezone = subscriptionDetails.studio.timezone;

    const zonedPauseDate = toZonedTime(
      subscriptionDetails.pause_date ?? pauseInfo.pause_date,
      timezone,
    );
    const zonedResumeDate = toZonedTime(
      subscriptionDetails.resume_date ?? pauseInfo.resume_date,
      timezone,
    );

    if (action === 'start') {
      return {
        member_first_name: subscriptionDetails.user.first_name,
        pause_start_date: format(zonedPauseDate, 'dd-MMM-yyyy'),
        pause_resume_date: format(zonedResumeDate, 'dd-MMM-yyyy'),
        cta_link: `${this.configService.get('CLIENT_URL')}/change-plan`,
      };
    }

    if (action === 'end') {
      return {
        member_first_name: subscriptionDetails.user.first_name,
        cta_link: `${this.configService.get('CLIENT_URL')}/book`,
      };
    }

    if (action === 'end_scheduled') {
      return {
        member_first_name: subscriptionDetails.user.first_name,
        pause_start_date: format(zonedPauseDate, 'dd-MMM-yyyy'),
        pause_resume_date: format(zonedResumeDate, 'dd-MMM-yyyy'),
        cta_link: `${this.configService.get('CLIENT_URL')}/membership`,
      };
    }

    return {
      subject: `Your membership will pause on ${format(zonedPauseDate, 'dd-MMM-yyyy')}`,
      member_first_name: subscriptionDetails.user.first_name,
      pause_start_date: format(zonedPauseDate, 'dd-MMM-yyyy'),
      pause_resume_date: format(zonedResumeDate, 'dd-MMM-yyyy'),
      cta_link: `${this.configService.get('CLIENT_URL')}/change-plan`,
    };
  }
}

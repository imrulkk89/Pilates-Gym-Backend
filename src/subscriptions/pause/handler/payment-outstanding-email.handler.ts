import { Injectable } from '@nestjs/common';
import { EmailHandler } from './email.handler';
import { HelperService } from 'src/helpers/helper.service';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { ConfigService } from '@nestjs/config';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { format, isSameDay } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

@Injectable()
export class PaymentOutstandingEmailHandler extends EmailHandler {
  constructor(
    readonly socketLabsService: SocketlabsService,
    readonly configService: ConfigService,
    readonly helperService: HelperService,
  ) {
    super(socketLabsService, configService, helperService);
  }

  protected async getPauseAction(
    subscriptionDetails: SubscriptionDetails,
  ): Promise<string> {
    const today = await this.helperService.getCurrentDate();

    if (isSameDay(subscriptionDetails.pause_date, today)) {
      return 'payment_outstanding';
    }
  }

  protected getEmailOptions(
    action: string,
    subscriptionDetails: SubscriptionDetails,
  ) {
    const timezone = subscriptionDetails.studio.timezone;

    const zonedPauseDate = toZonedTime(
      subscriptionDetails.pause_date,
      timezone,
    );
    const zonedResumeDate = toZonedTime(
      subscriptionDetails.resume_date,
      timezone,
    );

    if (action === 'payment_outstanding') {
      return {
        member_first_name: subscriptionDetails.user.first_name,
        pause_start_date: format(zonedPauseDate, 'dd-MMM-yyyy'),
        pause_resume_date: format(zonedResumeDate, 'dd-MMM-yyyy'),
        cta_link: `${this.configService.get('CLIENT_URL')}/payments`,
      };
    }
  }
}

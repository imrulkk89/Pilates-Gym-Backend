import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailHandler } from './email.handler';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { HelperService } from 'src/helpers/helper.service';
import { format } from 'date-fns';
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

  protected async getPauseAction(): Promise<string> {
    return 'payment_outstanding';
  }

  protected getEmailOptions(
    subscriptionDetails: SubscriptionDetails,
    pauseInfo?: PauseSubscriptionDto,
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

    return {
      member_first_name: subscriptionDetails.user.first_name,
      pause_start_date: format(zonedPauseDate, 'dd-MMM-yyyy'),
      pause_resume_date: format(zonedResumeDate, 'dd-MMM-yyyy'),
      cta_link: `${this.configService.get('CLIENT_URL')}/payments`,
    };
  }
}

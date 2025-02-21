import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { SocketLabsClient, MergeData } from '@socketlabs/email';
import { format, toZonedTime } from 'date-fns-tz';
import { BookingWithUserAndStudio } from 'src/booking/types';

@Injectable()
export class SocketlabsService {
  private socketlabs: SocketLabsClient;
  private testRecipientEmail: string;
  private isEmailActivated: boolean;

  constructor(configService: ConfigService) {
    this.socketlabs = new SocketLabsClient(
      parseInt(configService.get('SOCKETLABS_SERVER_ID')),
      configService.get('SOCKETLABS_INJECTION_API_KEY'),
    );

    this.testRecipientEmail =
      configService.get('STAGING_RECIPIENT_EMAIL') ?? '';

    this.isEmailActivated = configService.get('SEND_EMAILS') === 'true';
  }

  async sendEmail(
    recipientEmail: string,
    {
      subject = 'Sending A Test Message',
      templateId = 2, // 2 === Generic template on SocketLabs
      mergeData = {},
      fromEmail = 'support@notifications.prontopilates.com',
      fromName = 'Pronto Pilates Support',
      bcc = null,
    } = {},
  ): Promise<any> {
    try {
      const globalMergeData = [];

      Object.keys(mergeData).forEach((key) => {
        globalMergeData.push(new MergeData(key, mergeData[key]));
      });

      // Override recipient during testing
      let recipient = recipientEmail;
      if (this.testRecipientEmail) {
        recipient = this.testRecipientEmail;
      }

      const message: any = {
        to: recipient,
        from: {
          emailAddress: fromEmail,
          friendlyName: fromName,
        },
        subject,
        apiTemplate: templateId,
        messageType: 'bulk', // Merge Data only works on "bulk" email type
        globalMergeData,
      };

      if (bcc) {
        message.bcc = bcc;
      }

      if (this.isEmailActivated) {
        const res = await this.socketlabs.send(message);

        // EXAMPLE RESPONSE:
        // SendResponse {
        //   transactionReceipt: null,
        //   addressResults: null,
        //   result: { name: 'Success', value: 2, message: 'Successful send of message' },
        //   responseMessage: 'Successful send of message'
        // }

        return res.result;
      } else {
        console.log('Simulating Email: ', message);
        return message;
      }
    } catch (error) {
      Sentry.captureException(error);
      console.log('ERROR:', error);
    }
  }

  async sendWelcomeEmail(
    recipientEmail: string,
    { subject = 'Welcome to Pronto Pilates!', mergeData = {} } = {},
  ): Promise<any> {
    try {
      const globalMergeData = [];

      Object.keys(mergeData).forEach((key) => {
        globalMergeData.push(new MergeData(key, mergeData[key]));
      });

      // Override recipient during testing
      let recipient = recipientEmail;
      if (this.testRecipientEmail) {
        recipient = this.testRecipientEmail;
      }

      const message = {
        to: recipient,
        from: {
          emailAddress: 'support@notifications.prontopilates.com',
          friendlyName: 'Pronto Pilates Support',
        },
        subject,
        apiTemplate: 17, // Welcome email template on SocketLabs designer
        messageType: 'bulk',
        globalMergeData,
      };

      if (this.isEmailActivated) {
        const res = await this.socketlabs.send(message);

        return res.result;
      } else {
        console.log('Simulating Email: ', message);
        return message;
      }
    } catch (error) {
      Sentry.captureException(error);
      console.log('ERROR:', error);
    }
  }

  async sendBookingsCancelledEmail(removedBookings: BookingWithUserAndStudio[], emailTemplate) {
    const cancelledClassesList =
      removedBookings.reduce((acc: string, removedBooking: BookingWithUserAndStudio) => {
        // Generate the zoned date for the cancelled class
        const removedBookingZonedDate = toZonedTime(
          removedBooking.date,
          removedBooking.studio.timezone,
        );

        // Append the formatted date to the cancelled classes list
        const formattedDate = `${format(removedBookingZonedDate, 'iii. do MMM.')} at ${format(removedBookingZonedDate, 'p')} in ${removedBooking.studio.name}`;
        return acc + `<li>${formattedDate}</li>`;
      }, '<ul>') + '</ul>';

    const options = {
      ...emailTemplate,
      mergeData: {
        member_first_name: removedBookings[0].user.first_name,
        cancelled_classes: cancelledClassesList,
      },
    };

    // Send the email
    await this.sendEmail(removedBookings[0].user.email, options);
  }
}

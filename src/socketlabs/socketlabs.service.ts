import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SocketLabsClient } from '@socketlabs/email';

@Injectable()
export class SocketlabsService {
  private socketlabs: SocketLabsClient;
  constructor(configService: ConfigService) {
    this.socketlabs = new SocketLabsClient(
      parseInt(configService.get('SOCKETLABS_SERVER_ID')),
      configService.get('SOCKETLABS_INJECTION_API_KEY'),
    );
  }

  async sendEmail(
    recipientEmail: string,
    { subject = 'Sending A Test Message' } = {},
  ): Promise<any> {
    try {
      const message = {
        to: recipientEmail,
        from: 'support@notifications.prontopilates.com',
        subject,
        apiTemplate: 1, // Welcome email template on SocketLabs designer
        messageType: 'basic',
      };

      const res = await this.socketlabs.send(message);

      // TODO: return result to display on frontend, if needed.
      // EXAMPLE RESPONSE:
      // SendResponse {
      //   transactionReceipt: null,
      //   addressResults: null,
      //   result: { name: 'Success', value: 2, message: 'Successful send of message' },
      //   responseMessage: 'Successful send of message'
      // }
      console.log('SUCCESS:', res);
    } catch (error) {
      console.log('ERROR:', error);
    }
  }
}

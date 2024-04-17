import { Controller, Body, Post } from '@nestjs/common';
import { SocketlabsService } from './socketlabs.service';
import { SendEmailDto } from './dto/send-email.dto';

@Controller('socketlabs')
export class SocketlabsController {
  constructor(private readonly socketlabsService: SocketlabsService) {}

  @Post('send-email')
  async sendEmail(@Body() body: SendEmailDto): Promise<void> {
    const recipientEmail = body.email;
    const options: any = {};

    if (body.subject) {
      options.subject = body.subject;
    }

    if (body.mergeData) {
      options.mergeData = body.mergeData;
    }

    return await this.socketlabsService.sendEmail(recipientEmail, options);
  }
}

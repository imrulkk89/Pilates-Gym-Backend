import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { WebhookService } from './webhook.service';
import { ChargebeeWebhookDTO } from './dto/chargebee-webhook.dto';
import { ConfigService } from '@nestjs/config';

@Controller('webhook')
export class WebhookController {
  private static isProd: boolean = true;

  constructor(
    private readonly webhookService: WebhookService,
    private readonly configService: ConfigService,
  ) {
    this.init();
  }

  private async init(): Promise<void> {
    WebhookController.isProd =
      (await this.configService.get('CURRENT_ENV', 'production')) ===
      'production';
  }

  @Post('/chargebee')
  @HttpCode(HttpStatus.ACCEPTED)
  async chargebeeWebhook(@Body() body: ChargebeeWebhookDTO): Promise<any> {
    const eventType: string = body.event_type;

    if (!WebhookController.isProd) {
      console.log(
        `WebhookController::ChargebeeWebhook - event=> ${eventType} `,
      );
    }

    switch (eventType) {
      case 'subscription_renewed':
        this.webhookService.subscriptionRenewal(body.content);
        return { message: 'accepted' };
      case 'subscription_cancelled':
        this.webhookService.subscriptionCancelled(body.content);
        return { message: 'accepted' };
      case 'payment_failed':
        this.webhookService.paymentFailed(body.content);
        return { message: 'accepted' };
      case 'payment_succeeded':
        this.webhookService.paymentSucceeded(body.content);
        return { message: 'accepted' };
      case 'payment_refunded':
        this.webhookService.paymentRefunded(body.content);
        return { message: 'accepted' };
      case 'subscription_pause_scheduled':
        this.webhookService.subscriptionPaused(body.content);
        return { message: 'accepted' };
      case 'subscription_resumed':
        this.webhookService.subscriptionResumed(body.content);
        return { message: 'accepted' };
    }
    return;
  }

  @Post('/kisi')
  @HttpCode(HttpStatus.ACCEPTED)
  async kisiWebhook(@Body() body: any): Promise<any> {
    try {
      await this.webhookService.recordKisiActivity(body);
    } catch (error) {
      Sentry.captureException(error);
      console.log('Failed to save Kisi Event', error);
    }
  }
}

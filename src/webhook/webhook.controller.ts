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
    try {
      const eventType: string = body.event_type;

      const eventMethodMap: Record<string, string> = {
        subscription_renewed: 'subscriptionRenewal',
        subscription_cancelled: 'subscriptionCancelled',
        subscription_activated: 'subscriptionActivated',
        payment_failed: 'paymentFailed',
        payment_succeeded: 'paymentSucceeded',
        payment_refunded: 'paymentRefunded',
        subscription_paused: 'subscriptionPaused',
        subscription_resumed: 'subscriptionResumed',
        subscription_started: 'futureSubscriptionStarted',
      };

      const method = eventMethodMap[eventType];

      if (!WebhookController.isProd) {
        console.log(
          `WebhookController::ChargebeeWebhook - event=> ${eventType} `,
        );
      }

      if (method && typeof this.webhookService[method] === 'function') {
        this.webhookService[method](body.content);
        return { message: 'accepted' };
      }

      return;
    } catch (error) {
      console.log(error);
    }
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

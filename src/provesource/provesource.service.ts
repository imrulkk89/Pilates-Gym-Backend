import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { firstValueFrom } from 'rxjs';
import { ProveSourceSignupPayload } from './types/provesource-payload';

@Injectable()
export class ProveSourceService {
  private readonly logger = new Logger(ProveSourceService.name);
  private readonly isEnabled: boolean;
  private readonly isProd: boolean;
  private readonly webhookUrl: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly httpService: HttpService,
  ) {
    this.isEnabled =
      this.configService.get<string>('USE_PROVESOURCE', 'false') === 'true';
    this.isProd =
      this.configService.get<string>('CURRENT_ENV') === 'production';
    this.webhookUrl = this.configService.get<string>('PROVESOURCE_WEBHOOK_URL');
  }

  async trackSignup(
    userId: string,
    payload: ProveSourceSignupPayload,
  ): Promise<void> {
    if (!this.isEnabled) {
      this.logger.debug(
        `Skipping ProveSource (USE_PROVESOURCE=false) for user ${userId}`,
      );
      return;
    }

    if (!this.isProd) {
      this.logger.debug(
        `Skipping ProveSource (non-prod env) for user ${userId}`,
      );
      return;
    }

    if (!this.webhookUrl) {
      this.logger.warn(
        'PROVESOURCE_WEBHOOK_URL is not configured; skipping call',
      );
      return;
    }

    try {
      await firstValueFrom(
        this.httpService.post(this.webhookUrl, payload, {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    } catch (error) {
      // Fire-and-forget: never let ProveSource break signup.
      this.logger.error('Failed to POST to ProveSource', error);
      Sentry.withScope((scope) => {
        scope.setTransactionName('ProveSource signup webhook');
        scope.setExtras({ userId });
        Sentry.captureException(error);
      });
    }
  }
}

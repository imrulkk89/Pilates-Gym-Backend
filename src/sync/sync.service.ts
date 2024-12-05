import { Injectable } from '@nestjs/common';
import { SubscriptionSyncService } from './subscription/subscription-sync.service';
import * as Sentry from '@sentry/nestjs';

@Injectable()
export class SyncService {
  constructor(
    private readonly subscriptionSyncService: SubscriptionSyncService,
  ) {}

  async syncSubscriptions() {
    try {
      await this.subscriptionSyncService.syncSubscriptions();
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
    }
  }
}

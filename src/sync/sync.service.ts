import { Injectable } from '@nestjs/common';
import { SubscriptionSyncService } from './subscription/subscription-sync.service';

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
    }
  }
}

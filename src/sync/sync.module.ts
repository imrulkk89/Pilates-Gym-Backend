import { Module } from '@nestjs/common';
import { SyncService } from './sync.service';
import { SyncController } from './sync.controller';
import { SubscriptionSyncService } from './subscription/subscription-sync.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { HelperModule } from 'src/helpers/helper.module';
import { SUBSCRIPTION_INTERFACE} from 'src/subscriptions/repository/subscription.interface';
import { SubscriptionRepository } from 'src/subscriptions/repository/subscription.repository';

@Module({
  controllers: [SyncController],
  providers: [
    SyncService,
    SubscriptionSyncService,
    {
      provide: SUBSCRIPTION_INTERFACE,
      useClass: SubscriptionRepository,
    },
  ],
  imports: [PrismaModule, ChargebeeModule, AnalyticsModule, HelperModule],
})
export class SyncModule {}

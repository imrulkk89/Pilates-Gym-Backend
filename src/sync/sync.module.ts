import { Module } from '@nestjs/common';
import { SyncService } from './sync.service';
import { SyncController } from './sync.controller';
import { SubscriptionSyncService } from './subscription/subscription-sync.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { HelperModule } from 'src/helpers/helper.module';
import { SubscriptionRepositoryToken } from 'src/subscriptions/repository/subscription.repository';
import { PrismaSubscriptionRepository } from 'src/subscriptions/repository/prisma-subscription.repository';

@Module({
  controllers: [SyncController],
  providers: [
    SyncService,
    SubscriptionSyncService,
    {
      provide: SubscriptionRepositoryToken,
      useClass: PrismaSubscriptionRepository,
    },
  ],
  imports: [PrismaModule, ChargebeeModule, AnalyticsModule, HelperModule],
})
export class SyncModule {}

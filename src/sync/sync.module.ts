import { Module } from '@nestjs/common';
import { SyncService } from './sync.service';
import { SyncController } from './sync.controller';
import { SubscriptionSyncService } from './subscription/subscription-sync.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { AnalyticsModule } from 'src/segment/analytics.module';

@Module({
  controllers: [SyncController],
  providers: [SyncService, SubscriptionSyncService],
  imports: [PrismaModule, ChargebeeModule, AnalyticsModule],
})
export class SyncModule {}

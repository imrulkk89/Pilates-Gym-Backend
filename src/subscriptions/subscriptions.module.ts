import { Module } from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { SubscriptionsController } from './subscriptions.controller';
import { PauseService } from './pause';
import PauseFactory from './pause/factory/pause.factory';
import InstantPauseManager from './pause/factory/instant-pause.manager';
import SchedulePauseManager from './pause/factory/schedule-pause.manager';

@Module({
  providers: [
    SubscriptionsService,
    PauseService,
    PauseFactory,
    InstantPauseManager,
    SchedulePauseManager,
  ],
  imports: [
    PrismaModule,
    ChargebeeModule,
    AnalyticsModule,
    KisiModule,
    InvoiceModule,
  ],
  exports: [SubscriptionsService],
  controllers: [SubscriptionsController],
})
export class SubscriptionsModule {}

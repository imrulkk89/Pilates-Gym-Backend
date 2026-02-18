import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { BookingModule } from 'src/booking/booking.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { DoorAccessModule } from 'src/door-access/door-access.module';
import { HelperModule } from 'src/helpers/helper.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { StudioModule } from 'src/studio/studio.module';
import { CancelReasonModule } from './cancel-reason/cancel-reason.module';
import { ScheduleChangeGuard } from './guards/schedule-change.guard';
import { PauseAllowedGuard } from './pause/guards/pause-allowed.guard';
import { PauseModule } from './pause/pause.module';
import { EnrichCancelSubscriptionPipe } from './pipes/enrich-cancel-subscription.pipe';
import { SubscriptionRepository } from './repository/subscription.repository';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from './repository/subscription.repository.interface';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';
import { UpgradeModule } from './upgrade/upgrade.module';

@Module({
  providers: [
    SubscriptionsService,
    EnrichCancelSubscriptionPipe,
    PauseAllowedGuard,
    JwtOrTokenAuthGuard,
    ScheduleChangeGuard,
    {
      provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
      useClass: SubscriptionRepository,
    },
  ],
  imports: [
    PrismaModule,
    ChargebeeModule,
    AnalyticsModule,
    KisiModule,
    InvoiceModule,
    DoorAccessModule,
    PauseModule,
    StudioModule,
    JwtModule,
    HelperModule,
    UpgradeModule,
    SocketlabsModule,
    SchedulerModule,
    BookingModule,
    CancelReasonModule,
  ],
  exports: [SubscriptionsService],
  controllers: [SubscriptionsController],
})
export class SubscriptionsModule {}

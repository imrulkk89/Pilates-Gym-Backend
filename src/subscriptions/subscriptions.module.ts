import { Module } from '@nestjs/common';
import { SubscriptionsService } from './subscriptions.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { SubscriptionsController } from './subscriptions.controller';
import { PauseModule } from './pause/pause.module';
import { PauseAllowedGuard } from './pause/guards/pause-allowed.guard';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { JwtModule } from '@nestjs/jwt';
import { HelperModule } from 'src/helpers/helper.module';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from './repository/subscription.repository.interface';
import { SubscriptionRepository } from './repository/subscription.repository';
import { UpgradeModule } from './upgrade/upgrade.module';
import { StudioModule } from 'src/studio/studio.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { ScheduleChangeGuard } from './guards/schedule-change.guard';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { DoorAccessModule } from 'src/door-access/door-access.module';
import { BookingModule } from 'src/booking/booking.module';

@Module({
  providers: [
    SubscriptionsService,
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
  ],
  exports: [SubscriptionsService],
  controllers: [SubscriptionsController],
})
export class SubscriptionsModule {}

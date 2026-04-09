import { Module } from '@nestjs/common';
import { ActivityModule } from 'src/activity/activity.module';
import { BookingModule } from 'src/booking/booking.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { DoorAccessModule } from 'src/door-access/door-access.module';
import { HelperModule } from 'src/helpers/helper.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { PushModule } from 'src/push/push.module';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { StudioModule } from 'src/studio/studio.module';
import { PauseModule } from 'src/subscriptions/pause/pause.module';
import { SubscriptionRepository } from 'src/subscriptions/repository/subscription.repository';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionsModule } from 'src/subscriptions/subscriptions.module';
import { UpgradeModule } from 'src/subscriptions/upgrade/upgrade.module';
import { UsersModule } from 'src/users/users.module';
import { StreakModule } from 'src/streak/streak.module';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';

@Module({
  controllers: [WebhookController],
  providers: [
    WebhookService,
    {
      provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
      useClass: SubscriptionRepository,
    },
  ],
  imports: [
    PrismaModule,
    AnalyticsModule,
    ActivityModule,
    UsersModule,
    BookingModule,
    KisiModule,
    StudioModule,
    InvoiceModule,
    SocketlabsModule,
    ChargebeeModule,
    SchedulerModule,
    HelperModule,
    PauseModule,
    NotificationsModule,
    PushModule,
    UpgradeModule,
    DoorAccessModule,
    SubscriptionsModule,
    StreakModule,
  ],
})
export class WebhookModule {}

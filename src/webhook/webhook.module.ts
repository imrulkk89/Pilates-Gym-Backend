import { Module } from '@nestjs/common';
import { WebhookService } from './webhook.service';
import { WebhookController } from './webhook.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { ActivityModule } from 'src/activity/activity.module';
import { UsersModule } from 'src/users/users.module';
import { BookingModule } from 'src/booking/booking.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { StudioModule } from 'src/studio/studio.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { PauseModule } from 'src/subscriptions/pause/pause.module';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionRepository } from 'src/subscriptions/repository/subscription.repository';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { HelperModule } from 'src/helpers/helper.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { PushModule } from 'src/push/push.module';
import { UpgradeModule } from 'src/subscriptions/upgrade/upgrade.module';
import { DoorAccessModule } from 'src/door-access/door-access.module';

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
  ],
})
export class WebhookModule {}

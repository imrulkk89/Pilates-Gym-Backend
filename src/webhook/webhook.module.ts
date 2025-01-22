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
import { SubscriptionRepositoryToken } from 'src/subscriptions/repository/subscription.repository';
import { PrismaSubscriptionRepository } from 'src/subscriptions/repository/prisma-subscription.repository';

@Module({
  controllers: [WebhookController],
  providers: [
    WebhookService,
    {
      provide: SubscriptionRepositoryToken,
      useClass: PrismaSubscriptionRepository,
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
    PauseModule,
  ],
})
export class WebhookModule {}

import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { SurveyModule } from './survey/survey.module';
import { StudioModule } from './studio/studio.module';
import { ChargebeeModule } from './chargebee/chargebee.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { StateModule } from './state/state.module';
import { InvoiceModule } from './invoice/invoice.module';
import { WebhookModule } from './webhook/webhook.module';
import { CouponModule } from './coupon/coupon.module';
import { SocketlabsModule } from './socketlabs/socketlabs.module';
import { BookingModule } from './booking/booking.module';
import { ClassModule } from './class/class.module';
import { CreditHistoryModule } from './credit-history/credit-history.module';
import { ScriptsModule } from './scripts/scripts.module';
import { KisiModule } from './kisi/kisi.module';
import { ActivityModule } from './activity/activity.module';
import { ShopModule } from './shop/shop.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { SyncModule } from './sync/sync.module';
import { NotificationsModule } from './notifications/notifications.module';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';
import { HelperModule } from './helpers/helper.module';
import { PushModule } from './push/push.module';
import { PrismaModule } from './prisma/prisma.module';
import { CountryModule } from './country/country.module';
import { PricingController } from './pricing/pricing.controller';
import { PricingModule } from './pricing/pricing.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        connection: {
          host: configService.getOrThrow('REDIS_HOST', 'localhost'),
          port: configService.getOrThrow<number>('REDIS_PORT', 6379),
        },
      }),
      inject: [ConfigService],
    }),
    BullBoardModule.forRoot({
      route: '/queues',
      adapter: ExpressAdapter,
    }),
    SurveyModule,
    StudioModule,
    ChargebeeModule,
    AuthModule,
    UsersModule,
    SubscriptionsModule,
    StateModule,
    InvoiceModule,
    WebhookModule,
    CouponModule,
    SocketlabsModule,
    BookingModule,
    ClassModule,
    CreditHistoryModule,
    ScriptsModule,
    KisiModule,
    ActivityModule,
    ShopModule,
    SchedulerModule,
    SyncModule,
    NotificationsModule,
    PushModule,
    HelperModule,
    PrismaModule,
    CountryModule,
    PricingModule,
  ],
  controllers: [AppController, PricingController],
  providers: [AppService],
})
export class AppModule {}

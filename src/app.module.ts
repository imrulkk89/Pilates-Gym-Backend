import { ExpressAdapter } from '@bull-board/express';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ActivityModule } from './activity/activity.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { BookingModule } from './booking/booking.module';
import { ChargebeeModule } from './chargebee/chargebee.module';
import { ClassModule } from './class/class.module';
import { CouponModule } from './coupon/coupon.module';
import { CreditHistoryModule } from './credit-history/credit-history.module';
import { FeatureFlagModule } from './feature-flag/feature-flag.module';
import { HelperModule } from './helpers/helper.module';
import { InvoiceModule } from './invoice/invoice.module';
import { CommonModule } from './common/common.module';
import { KisiModule } from './kisi/kisi.module';
import { DoorAccessModule } from './door-access/door-access.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PrismaModule } from './prisma/prisma.module';
import { CountryModule } from './country/country.module';
import { ChargebeeEstimateModule } from './chargebee-estimate/chargebee-estimate.module';
import { PushModule } from './push/push.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { ScriptsModule } from './scripts/scripts.module';
import { ShopModule } from './shop/shop.module';
import { SocketlabsModule } from './socketlabs/socketlabs.module';
import { StateModule } from './state/state.module';
import { StudioModule } from './studio/studio.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { SurveyModule } from './survey/survey.module';
import { SyncModule } from './sync/sync.module';
import { UsersModule } from './users/users.module';
import { WebhookModule } from './webhook/webhook.module';
import { PublicModule } from './public/public.module';
import { ClassRatingModule } from './class-rating/class-rating.module';
import { StreakModule } from './streak/streak.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CommonModule,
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
    DoorAccessModule,
    ActivityModule,
    ShopModule,
    SchedulerModule,
    SyncModule,
    NotificationsModule,
    PushModule,
    HelperModule,
    PrismaModule,
    CountryModule,
    ChargebeeEstimateModule,
    FeatureFlagModule,
    PublicModule,
    ClassRatingModule,
    StreakModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

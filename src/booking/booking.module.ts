import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { CreditHistoryModule } from 'src/credit-history/credit-history.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { ActivityModule } from 'src/activity/activity.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { BookingService } from './booking.service';
import { BookingController } from './booking.controller';
import { WaitlistService } from './waitlist.service';
import { BookingHelperService } from './booking-helper.service';
import { BookGuard } from './guards/book.guard';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { NewCreditHistoryRepository } from 'src/credit-history/credit-history-new.repository';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionRepository } from 'src/subscriptions/repository/subscription.repository';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { NotificationsModule } from 'src/notifications/notifications.module';

@Module({
  imports: [
    PrismaModule,
    CreditHistoryModule,
    ChargebeeModule,
    SocketlabsModule,
    ActivityModule,
    AnalyticsModule,
    InvoiceModule,
    SchedulerModule,
    JwtModule,
    NotificationsModule,
  ],
  controllers: [BookingController],
  providers: [
    BookingService,
    WaitlistService,
    {
      provide: CREDIT_HISTORY_REPOSITORY,
      // useClass: CreditHistoryRepository,
      useClass: NewCreditHistoryRepository,
    },
    BookingHelperService,
    BookGuard,
    JwtOrTokenAuthGuard,
    {
      provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
      useClass: SubscriptionRepository,
    },
  ],
  exports: [BookingService],
})
export class BookingModule {}

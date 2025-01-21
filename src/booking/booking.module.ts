import { Module } from '@nestjs/common';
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
// import { CreditHistoryRepository } from 'src/credit-history/credit-history.repository';
import { BookingHelperService } from './booking-helper.service';
import { PrismaBookingRepository } from './repository/prisma-booking.repository';
import { BOOKING_REPOSITORY } from './repository/constants';
import { BookGuard } from './guards/book.guard';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { NewCreditHistoryRepository } from 'src/credit-history/credit-history-new.repository';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { SubscriptionRepository } from 'src/subscriptions/repository/subscription.repository';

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
    {
      provide: BOOKING_REPOSITORY,
      useClass: PrismaBookingRepository,
    },
    BookGuard,
    SubscriptionRepository,
  ],
  exports: [BookingService],
})
export class BookingModule {}

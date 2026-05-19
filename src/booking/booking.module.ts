import { Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ActivityModule } from 'src/activity/activity.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { NewCreditHistoryRepository } from 'src/credit-history/credit-history-new.repository';
import { CreditHistoryModule } from 'src/credit-history/credit-history.module';
import { HelperModule } from 'src/helpers/helper.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { SubscriptionRepository } from 'src/subscriptions/repository/subscription.repository';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from 'src/subscriptions/repository/subscription.repository.interface';
import { BookingHelperService } from './booking-helper.service';
import { BookingController } from './booking.controller';
import { BookingService } from './booking.service';
import { AuditTimestampPipe } from './pipes/audit-timestamp.pipe';
import { BulkAuditTimestampPipe } from './pipes/bulk-audit-timestamp.pipe';
import { BookGuard } from './guards/book.guard';
import { WaitlistService } from './waitlist.service';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { StudioModule } from 'src/studio/studio.module';

@Module({
  imports: [
    PrismaModule,
    CreditHistoryModule,
    ChargebeeModule,
    SocketlabsModule,
    forwardRef(() => ActivityModule),
    AnalyticsModule,
    InvoiceModule,
    SchedulerModule,
    JwtModule,
    HelperModule,
    forwardRef(() => NotificationsModule),
    StudioModule,
  ],
  controllers: [BookingController],
  providers: [
    AuditTimestampPipe,
    BulkAuditTimestampPipe,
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

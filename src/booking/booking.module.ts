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
import { CreditHistoryRepository } from 'src/credit-history/credit-history.repository';
import { BookingHelperService } from './booking-helper.service';
import { BookingRefundService } from './booking-refund/booking-refund.service';
import { RefundStrategyFactory } from './booking-refund/refund-strategy.factory';
import { RegularClass } from './booking-refund/regular-class';
import { PurchasedClass } from './booking-refund/purchased-class';
import { NonExpiringClass } from './booking-refund/nonexpiring-class';



@Module({
  imports: [
    PrismaModule,
    CreditHistoryModule,
    ChargebeeModule,
    SocketlabsModule,
    ActivityModule,
    AnalyticsModule,
    InvoiceModule,
  ],
  controllers: [BookingController],
  providers: [
    BookingService,
    WaitlistService,
    CreditHistoryRepository,
    BookingHelperService,
    BookingRefundService,
    RefundStrategyFactory,
    RegularClass,
    PurchasedClass,
    NonExpiringClass
  ],
  exports: [BookingService],
})
export class BookingModule {}

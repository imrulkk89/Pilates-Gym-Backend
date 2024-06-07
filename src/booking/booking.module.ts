import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { CreditHistoryModule } from 'src/credit-history/credit-history.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { ActivityModule } from 'src/activity/activity.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { BookingService } from './booking.service';
import { BookingController } from './booking.controller';
import { WaitlistService } from './waitlist.service';

@Module({
  imports: [
    PrismaModule,
    CreditHistoryModule,
    ChargebeeModule,
    SocketlabsModule,
    ActivityModule,
    AnalyticsModule,
  ],
  controllers: [BookingController],
  providers: [BookingService, WaitlistService],
  exports: [BookingService],
})
export class BookingModule {}

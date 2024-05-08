import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { CreditHistoryModule } from 'src/credit-history/credit-history.module';
import { BookingService } from './booking.service';
import { BookingController } from './booking.controller';

@Module({
  imports: [PrismaModule, CreditHistoryModule],
  controllers: [BookingController],
  providers: [BookingService],
})
export class BookingModule {}

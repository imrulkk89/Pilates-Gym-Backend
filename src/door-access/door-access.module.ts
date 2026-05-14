import { Module, forwardRef } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { PrismaModule } from 'src/prisma/prisma.module';
import { VerkadaModule } from 'src/verkada/verkada.module';
import { ActivityModule } from 'src/activity/activity.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { BookingModule } from 'src/booking/booking.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { StreakModule } from 'src/streak/streak.module';
import { DoorAccessProviderFactory } from './factory/door-access-provider.factory';
import { DoorAccessService } from './door-access.service';
import { DoorAccessController } from './door-access.controller';
import { VerkadaProvider } from './providers/verkada.provider';
// Future providers can be imported here:
// import { KisiProvider } from './providers/kisi.provider';

@Module({
  imports: [
    HttpModule,
    ConfigModule,
    JwtModule,
    PrismaModule,
    VerkadaModule,
    forwardRef(() => ActivityModule),
    AnalyticsModule,
    forwardRef(() => BookingModule),
    InvoiceModule,
    SchedulerModule,
    forwardRef(() => StreakModule),
  ],
  controllers: [DoorAccessController],
  providers: [
    JwtOrTokenAuthGuard,
    // Provider implementations
    VerkadaProvider,
    // Future providers:
    // KisiProvider,

    // Factory and service
    DoorAccessProviderFactory,
    DoorAccessService,
  ],
  exports: [
    DoorAccessService,
    DoorAccessProviderFactory, // Export factory for advanced use cases
  ],
})
export class DoorAccessModule {}

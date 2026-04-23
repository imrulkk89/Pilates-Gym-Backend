import { forwardRef, Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { SubscriptionsModule } from 'src/subscriptions/subscriptions.module';
import { UsersController } from './users.controller';
import { DnsModule } from 'src/dns/dns.module';
import { EmailDomainValidator } from 'src/common/validators/email-domain-validator';
import { KisiModule } from 'src/kisi/kisi.module';
import { DoorAccessModule } from 'src/door-access/door-access.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { HelperModule } from 'src/helpers/helper.module';
import { PauseModule } from 'src/subscriptions/pause/pause.module';
import { BookingModule } from 'src/booking/booking.module';

@Module({
  imports: [
    PrismaModule,
    ChargebeeModule,
    forwardRef(() => SubscriptionsModule),
    forwardRef(() => BookingModule),
    PauseModule,
    DnsModule,
    KisiModule,
    DoorAccessModule,
    InvoiceModule,
    SchedulerModule,
    SocketlabsModule,
    AnalyticsModule,
    HelperModule,
  ],
  providers: [UsersService, EmailDomainValidator],
  exports: [UsersService],
  controllers: [UsersController],
})
export class UsersModule {}

import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { SubscriptionsModule } from 'src/subscriptions/subscriptions.module';
import { UsersController } from './users.controller';
import { DnsModule } from 'src/dns/dns.module';
import { EmailDomainValidator } from 'src/common/validators/email-domain-validator';
import { KisiModule } from 'src/kisi/kisi.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { HelperService } from 'src/helpers/helper.service';

@Module({
  imports: [
    PrismaModule,
    ChargebeeModule,
    SubscriptionsModule,
    DnsModule,
    KisiModule,
    InvoiceModule,
    SchedulerModule,
    SocketlabsModule,
    AnalyticsModule,
  ],
  providers: [UsersService, EmailDomainValidator, HelperService],
  exports: [UsersService],
  controllers: [UsersController],
})
export class UsersModule {}

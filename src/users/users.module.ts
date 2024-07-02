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

@Module({
  imports: [
    PrismaModule,
    ChargebeeModule,
    SubscriptionsModule,
    DnsModule,
    KisiModule,
    InvoiceModule,
  ],
  providers: [UsersService, EmailDomainValidator],
  exports: [UsersService],
  controllers: [UsersController],
})
export class UsersModule {}

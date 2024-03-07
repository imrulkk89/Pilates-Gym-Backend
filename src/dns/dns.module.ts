
import { Module } from '@nestjs/common';
import { DnsService } from './dns.service';
import { EmailDomainValidator } from 'src/common/validators/email-domain-validator';

@Module({
  providers: [DnsService],
  exports: [DnsService],
})
export class DnsModule {}

import { Module } from '@nestjs/common';
import { InvoiceService } from './invoice.service';
import { InvoiceController } from './invoice.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { KisiModule } from 'src/kisi/kisi.module';
import { VerkadaModule } from 'src/verkada/verkada.module';

@Module({
  controllers: [InvoiceController],
  providers: [InvoiceService],
  imports: [PrismaModule, ChargebeeModule, KisiModule, VerkadaModule],
  exports: [InvoiceService],
})
export class InvoiceModule {}

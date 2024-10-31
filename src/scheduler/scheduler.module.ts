import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { TaskService } from './task.service';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { InvoiceModule } from 'src/invoice/invoice.module';

@Module({
  providers: [SchedulerService, TaskService],
  imports: [PrismaModule, ChargebeeModule, InvoiceModule],
  exports: [SchedulerService, TaskService],
})
export class SchedulerModule {}

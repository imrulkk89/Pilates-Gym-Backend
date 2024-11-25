import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { TaskService } from './task.service';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ConfigModule } from '@nestjs/config';

@Module({
  providers: [SchedulerService, TaskService],
  imports: [
    ConfigModule,
    PrismaModule,
    ChargebeeModule,
    InvoiceModule,
    BullModule.registerQueue({
      name: 'crons',
    }),
    BullBoardModule.forFeature({
      name: 'crons',
      adapter: BullMQAdapter, //or use BullAdapter if you're using bull instead of bullMQ
    }),
  ],
  exports: [SchedulerService, TaskService],
})
export class SchedulerModule {}

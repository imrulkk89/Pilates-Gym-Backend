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
import { SchedulerController } from './scheduler.controller';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { JwtModule } from '@nestjs/jwt';

@Module({
  providers: [SchedulerService, TaskService, JwtOrTokenAuthGuard],
  imports: [
    ConfigModule,
    PrismaModule,
    ChargebeeModule,
    InvoiceModule,
    JwtModule,
    BullModule.registerQueue({
      name: 'crons',
    }),
    BullBoardModule.forFeature({
      name: 'crons',
      adapter: BullMQAdapter, //or use BullAdapter if you're using bull instead of bullMQ
    }),
  ],
  exports: [SchedulerService, TaskService],
  controllers: [SchedulerController],
})
export class SchedulerModule {}

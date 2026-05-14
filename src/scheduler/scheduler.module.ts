import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { BullBoardModule } from '@bull-board/nestjs';
import { BullModule } from '@nestjs/bullmq';
import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { HelperModule } from 'src/helpers/helper.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { StudioModule } from 'src/studio/studio.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { SchedulerController } from './scheduler.controller';
import { SchedulerService } from './scheduler.service';
import { TaskService } from './task.service';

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
    forwardRef(() => HelperModule),
    StudioModule,
    forwardRef(() => NotificationsModule),
  ],
  exports: [SchedulerService, TaskService],
  controllers: [SchedulerController],
})
export class SchedulerModule {}

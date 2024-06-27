import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service'; 
import { PrismaModule } from 'src/prisma/prisma.module';
import { TaskService } from './task.service';

@Module({
  providers: [SchedulerService, TaskService],
  imports: [PrismaModule],
  exports: [SchedulerService]
})
export class SchedulerModule {}

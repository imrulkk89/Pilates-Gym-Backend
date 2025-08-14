import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ScheduledJob } from '@pronto-pilates/pronto-database';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { ScheduleJobDto } from './dto/schedule-job.dto';
import { SchedulerService } from './scheduler.service';

@Controller('scheduler')
export class SchedulerController {
  constructor(private readonly schedulerService: SchedulerService) {}

  @UseGuards(JwtOrTokenAuthGuard)
  @Post('schedule-job')
  async scheduleJob(@Body() body: ScheduleJobDto): Promise<ScheduledJob> {
    return this.schedulerService.createOrUpdateSchedule(
      body.executeAt,
      body.jobType,
      body.persist,
      body.data,
      body.schedule_id,
    );
  }
}

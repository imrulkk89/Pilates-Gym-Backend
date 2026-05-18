import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { ScheduledJob, ScheduledJobType } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { TaskService } from './task.service';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { addMinutes, addSeconds, isBefore } from 'date-fns';
import { ConfigService } from '@nestjs/config';
import { BookingWithClass } from './types/booking-with-class.type';

@Injectable()
export class SchedulerService implements OnModuleInit {
  private readonly logger = new Logger(SchedulerService.name);
  private isDev: boolean;
  private runCrons: boolean;
  private readonly classCelebrationDelayMinutes: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly task: TaskService,
    private readonly schedulerRegistry: SchedulerRegistry,
    configService: ConfigService,
    @InjectQueue('crons') private cronQueue: Queue,
  ) {
    this.isDev = configService.get<string>('CURRENT_ENV') === 'development';
    const runCronsEnv = configService.get<string>('RUN_CRONS');

    this.runCrons =
      runCronsEnv !== undefined && runCronsEnv.toLowerCase() === 'true';

    const delayEnv = parseInt(
      configService.get<string>('CLASS_CELEBRATION_NOTIFICATION_DELAY', '60'),
      10,
    );
    this.classCelebrationDelayMinutes =
      Number.isFinite(delayEnv) && delayEnv >= 0 ? delayEnv : 60;
  }

  //this function will be triggered when application starts
  async onModuleInit() {
    // We only want to run crons in our primary region's server (currently AU)
    // While crons will still be queued in other regions at the moment they are scheduled,
    // this ensures that they are only re-queued in the primary region on server restart
    if (!this.runCrons) {
      console.log('Crons are disabled. Skipping cron restoration/scheduling.');
      return;
    }

    const jobs = await this.prisma.scheduledJob.findMany({
      where: { is_active: true },
    });

    jobs.forEach((item: ScheduledJob) => {
      return this.scheduleJob(
        item.id,
        new Date(item.execute_at),
        item.job_type,
        item.meta_data,
      );
    });
  }

  private async scheduleJob(
    schedule_id: string,
    date: Date,
    jobType: ScheduledJobType,
    data: any,
  ) {
    // Mostly for dev only. Delete past scheduled job from DB and do not set cron
    if (isBefore(date, new Date())) {
      await this.prisma.scheduledJob.delete({ where: { id: schedule_id } });
      console.log(`Scheduled job ${schedule_id} in the past. Record deleted.`);
      return;
    }

    // Override execution date for development
    let executionDate = date;

    if (this.isDev && jobType === ScheduledJobType.BOOKING_NO_SHOW) {
      executionDate = addSeconds(new Date(), 10);
    }

    const cronString = `${executionDate.getSeconds()} ${executionDate.getMinutes()} ${executionDate.getHours()} ${executionDate.getDate()} ${executionDate.getMonth() + 1} *`;
    const jobName = `${jobType}-${schedule_id}`; // Used to identify a job for editing etc. later

    const job = new CronJob(`${cronString}`, async () => {
      let nextScheduleDate: Date = executionDate;
      let persist: boolean = false;

      switch (jobType) {
        case ScheduledJobType.DEFAULT:
          console.log(`Default Schedule job executed.`);
          break;
        case ScheduledJobType.BOOKING_NO_SHOW:
          await this.cronQueue.add(ScheduledJobType.BOOKING_NO_SHOW, data, {
            jobId: schedule_id,
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 1000,
            },
          });

          console.log(
            `No Show Fee Job executed for booking id: ${data.booking_id}`,
          );

          break;
        case ScheduledJobType.ANNUAL_SUBS_CREDIT_RENEW:
          nextScheduleDate = await this.task.renewYearlySubsCredit(data);

          //If next schedule date is in the future, only then activate the scheduler if needed
          if (nextScheduleDate > new Date()) persist = true;

          console.log(
            `Annual Subscription Credit Renew Job executed for subscription id: ${data.subscription_id}`,
          );
          break;
        case ScheduledJobType.POST_CLASS_CELEBRATION:
          await this.cronQueue.add(
            ScheduledJobType.POST_CLASS_CELEBRATION,
            data,
            {
              jobId: schedule_id,
              attempts: 3,
              backoff: { type: 'exponential', delay: 1000 },
            },
          );
          console.log(
            `Post Class Celebration Job executed for booking id: ${data.booking_id}`,
          );
          break;
      }

      if (persist) {
        console.log('Setting new Cron');
        await this.createOrUpdateSchedule(
          nextScheduleDate,
          jobType,
          persist,
          data,
          schedule_id,
        );
      } else {
        await this.prisma.scheduledJob.delete({
          where: { id: schedule_id },
        });
      }
    });

    // We keep this code outside the job itself, to ensure jobs are always deleted before they are added again.
    // In order to persist the cron and start it again, delete it if it does exist
    if (this.schedulerRegistry.doesExist('cron', jobName)) {
      this.schedulerRegistry.deleteCronJob(jobName);
    }

    this.schedulerRegistry.addCronJob(jobName, job);
    job.start();

    console.log(
      `Cron: Job ${jobName} added for execution on ${executionDate}.`,
    );
  }

  async createOrUpdateSchedule(
    executeAt: string | Date,
    jobType: ScheduledJobType,
    persist: boolean,
    data?: any,
    schedule_id?: string,
  ): Promise<ScheduledJob> {
    const updateData: any = {
      execute_at: executeAt || new Date(),
      job_type: jobType || ScheduledJobType.DEFAULT,
      meta_data: data ?? {},
      is_active: persist || false,
    };

    const scheduleInfo: ScheduledJob = await this.prisma.scheduledJob.upsert({
      where: { id: schedule_id ?? '' },
      update: updateData,
      // When a deterministic schedule_id is provided, persist it as the row id
      // so that subsequent upserts with the same key target the existing row
      // instead of generating a fresh UUID and inserting a duplicate.
      create: schedule_id ? { id: schedule_id, ...updateData } : updateData,
    });

    //Schedule the created/updated job
    await this.scheduleJob(
      scheduleInfo.id,
      scheduleInfo.execute_at,
      scheduleInfo.job_type,
      scheduleInfo.meta_data,
    );

    return scheduleInfo;
  }

  async removeScheduledJob(schedule_id: string, jobName: string) {
    if (this.schedulerRegistry.doesExist('cron', jobName)) {
      this.schedulerRegistry.deleteCronJob(jobName);
    }

    await this.prisma.scheduledJob.delete({
      where: { id: schedule_id },
    });
  }

  /**
   * Schedules a POST_CLASS_CELEBRATION notification for a single attended booking,
   * firing `CLASS_CELEBRATION_NOTIFICATION_DELAY` minutes after the class ends
   * (defaults to 60 when the env var is absent or invalid). Safe to call from
   * check-in flows (door unlock, Kisi webhook); resolves without throwing so
   * callers can use a fire-and-forget pattern.
   */
  async schedulePostClassCelebration(params: {
    userId: string;
    booking: BookingWithClass;
  }): Promise<void> {
    const { userId, booking } = params;

    try {
      const classInstance = booking.class;
      if (!classInstance?.end_date) return;

      const executeAt = addMinutes(new Date(classInstance.end_date), this.classCelebrationDelayMinutes);

      // Deterministic schedule id keyed on (job_type, booking_id) so that
      // duplicate or retried check-in events for the same booking reuse the
      // existing scheduled_job row instead of inserting new ones.
      const scheduleId = `${ScheduledJobType.POST_CLASS_CELEBRATION}-${booking.id}`;

      await this.createOrUpdateSchedule(
        executeAt,
        ScheduledJobType.POST_CLASS_CELEBRATION,
        true, // persist so the job is restored on server restart; cleared after execution by the cron callback's `else` branch
        {
          user_id: userId,
          booking_id: booking.id,
          studio_id: booking.studio_id,
          class_type_id: classInstance.class_type_id,
          class_template_id: classInstance.class_template_id,
          start_time: classInstance.start_time,
          class_end_date: classInstance.end_date,
        },
        scheduleId,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to schedule post-class celebration for booking ${booking.id}: ${message}`,
      );
    }
  }
}

import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Job } from 'bullmq';
import { ActivityService } from './activity.service';
import {
  SEGMENT_ATTENDANCE_QUEUE,
  SEGMENT_ATTENDANCE_SYNC_JOB,
  SegmentAttendanceSyncJobData,
} from './segment-attendance.constants';

@Injectable()
@Processor(SEGMENT_ATTENDANCE_QUEUE)
export class SegmentAttendanceSyncProcessor extends WorkerHost {
  constructor(private readonly activityService: ActivityService) {
    super();
  }

  async process(job: Job<SegmentAttendanceSyncJobData>): Promise<void> {
    if (job.name !== SEGMENT_ATTENDANCE_SYNC_JOB) {
      const error = new Error(
        `Unknown job on ${SEGMENT_ATTENDANCE_QUEUE}: ${job.name}`,
      );
      Sentry.withScope((scope) => {
        scope.setTransactionName('Segment attendance sync processor');
        Sentry.captureException(error);
      });
      // Discard immediately — retrying won't change the job name.
      job.discard();
      return;
    }

    await this.activityService.executeSyncAttendanceSegmentTraits(
      job.data.userId,
      job.data.excludedClassTypes,
    );
  }
}

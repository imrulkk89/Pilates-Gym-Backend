import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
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
      throw new Error(
        `Unknown job on ${SEGMENT_ATTENDANCE_QUEUE}: ${job.name}`,
      );
    }

    await this.activityService.executeSyncAttendanceSegmentTraits(
      job.data.userId,
      job.data.excludedClassTypes,
    );
  }
}

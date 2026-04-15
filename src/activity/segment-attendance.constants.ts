/** BullMQ queue for deferred Segment attendance trait sync (reduces load on check-in paths). */
export const SEGMENT_ATTENDANCE_QUEUE = 'segment-attendance';

export const SEGMENT_ATTENDANCE_SYNC_JOB = 'sync-attendance-traits';

export type SegmentAttendanceSyncJobData = {
  userId: string;
  excludedClassTypes: string[];
};

import { createHash } from 'node:crypto';

/** BullMQ queue for deferred Segment attendance trait sync (reduces load on check-in paths). */
export const SEGMENT_ATTENDANCE_QUEUE = 'segment-attendance';

export const SEGMENT_ATTENDANCE_SYNC_JOB = 'sync-attendance-traits';

export type SegmentAttendanceSyncJobData = {
  userId: string;
  excludedClassTypes: string[];
};

/**
 * Custom BullMQ job id: at most one waiting/active job per user and exclusion profile.
 * Different `excludedClassTypes` → different id, so a new payload is not dropped by dedupe.
 */
export function getSegmentAttendanceSyncJobId(
  userId: string,
  excludedClassTypes: readonly string[],
): string {
  const sorted = [...excludedClassTypes].sort();
  const fingerprint = createHash('sha256')
    .update(JSON.stringify(sorted))
    .digest('hex')
    .slice(0, 16);
  return `${SEGMENT_ATTENDANCE_SYNC_JOB}-${userId}-${fingerprint}`;
}

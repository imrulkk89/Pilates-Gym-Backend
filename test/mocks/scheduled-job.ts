import { ScheduledJobType } from '@pronto-pilates/pronto-database';

export const mockScheduledJob = {
  id: '123',
  job_type: ScheduledJobType.DEFAULT,
  execute_at: new Date(),
  meta_data: null,
  is_active: true,
  created_at: new Date(),
};

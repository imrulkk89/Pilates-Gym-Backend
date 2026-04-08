import { UserStreakEvent, UserStreakEventType } from '@prisma/client';
import { DeepPartial } from 'test/utils/deep-partial';

export const buildUserStreakEvent = (
  overrides: DeepPartial<UserStreakEvent> = {},
): UserStreakEvent => {
  const now = new Date('2030-01-07T00:00:00.000Z');

  return {
    id: 'streak-event-1',
    user_id: 'user-1',
    event_type: UserStreakEventType.STREAK_STARTED,
    streak_value: 1,
    week_date: new Date('2030-01-07T00:00:00.000Z'),
    created_at: now,
    ...overrides,
  };
};

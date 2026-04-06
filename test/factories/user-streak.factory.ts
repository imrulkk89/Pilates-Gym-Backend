import { UserStreak } from '@prisma/client';
import { DeepPartial } from 'test/utils/deep-partial';

export const buildUserStreak = (
  overrides: DeepPartial<UserStreak> = {},
): UserStreak => {
  const now = new Date('2030-01-07T00:00:00.000Z');

  return {
    id: 'streak-1',
    user_id: 'user-1',
    current_streak: 3,
    longest_streak: 5,
    streak_start_date: new Date('2029-12-17T00:00:00.000Z'),
    last_attended_week: new Date('2029-12-31T00:00:00.000Z'),
    is_at_risk: false,
    first_notified_at: null,
    second_notified_at: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
};

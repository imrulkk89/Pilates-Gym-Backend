import { UserStreakEventType } from '@prisma/client';

export type Scenario = {
  key: string;
  email: string;
  attendedWeekOffsets: number[];
  /**
   * Extra Wednesday attendances seeded purely to push the user above the
   * activity-metrics visibility threshold (>= 3 attended classes). These weeks
   * must be non-consecutive and gapped from `attendedWeekOffsets` so they do
   * not extend the scripted streak shape if the streak ever gets recomputed
   * from raw bookings.
   */
  fillerAttendedWeekOffsets?: number[];
  /**
   * Live-progression scenarios are authored so a real check-in during the
   * current studio week flips the user to the next milestone. The seed script
   * may shift these offsets post-Wednesday, when the booking-safe anchor is
   * already the current ISO week.
   */
  usesLiveProgressionOffsets?: boolean;
  finalStreak: {
    current_streak: number;
    longest_streak: number;
    is_at_risk: boolean;
    streak_start_date_offset: number | null;
    last_attended_week_offset: number | null;
  } | null;
  events: Array<{
    event_type: UserStreakEventType;
    week_offset: number;
    streak_value: number;
  }>;
};

export const SCENARIOS: Scenario[] = [
  {
    key: 'no_streak',
    email: 'streak-test-no-streak@prontotest.com',
    attendedWeekOffsets: [],
    fillerAttendedWeekOffsets: [-20, -18, -16],
    finalStreak: null,
    events: [],
  },
  {
    key: '1_week',
    email: 'streak-test-1-week@prontotest.com',
    attendedWeekOffsets: [0],
    fillerAttendedWeekOffsets: [-20, -18],
    finalStreak: {
      current_streak: 1,
      longest_streak: 1,
      is_at_risk: false,
      streak_start_date_offset: 0,
      last_attended_week_offset: 0,
    },
    events: [{ event_type: 'STREAK_ACTIVE', week_offset: 0, streak_value: 1 }],
  },
  {
    key: '1_week_with_empty_week',
    email: 'streak-test-1-week-with-empty-week@prontotest.com',
    attendedWeekOffsets: [-2],
    fillerAttendedWeekOffsets: [-20, -18],
    finalStreak: {
      current_streak: 1,
      longest_streak: 1,
      is_at_risk: true,
      streak_start_date_offset: -2,
      last_attended_week_offset: -2,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 1 },
      { event_type: 'STREAK_FROZEN', week_offset: -1, streak_value: 1 },
    ],
  },
  {
    key: '4_week',
    email: 'streak-test-4-week@prontotest.com',
    attendedWeekOffsets: [-3, -2, -1, 0],
    finalStreak: {
      current_streak: 4,
      longest_streak: 4,
      is_at_risk: false,
      streak_start_date_offset: -3,
      last_attended_week_offset: 0,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: 0, streak_value: 4 },
    ],
  },
  {
    key: '9_week',
    email: 'streak-test-9-week@prontotest.com',
    attendedWeekOffsets: [-8, -7, -6, -5, -4, -3, -2, -1, 0],
    finalStreak: {
      current_streak: 9,
      longest_streak: 9,
      is_at_risk: false,
      streak_start_date_offset: -8,
      last_attended_week_offset: 0,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 6 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 7 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 8 },
      { event_type: 'STREAK_ACTIVE', week_offset: 0, streak_value: 9 },
    ],
  },
  {
    key: '14_week',
    email: 'streak-test-14-week@prontotest.com',
    attendedWeekOffsets: [
      -13, -12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, -1, 0,
    ],
    finalStreak: {
      current_streak: 14,
      longest_streak: 14,
      is_at_risk: false,
      streak_start_date_offset: -13,
      last_attended_week_offset: 0,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -13, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -12, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -11, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -10, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -9, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 6 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 7 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 8 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 9 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 10 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 11 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 12 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 13 },
      { event_type: 'STREAK_ACTIVE', week_offset: 0, streak_value: 14 },
    ],
  },
  {
    key: '19_week',
    email: 'streak-test-19-week@prontotest.com',
    attendedWeekOffsets: [
      -18, -17, -16, -15, -14, -13, -12, -11, -10, -9, -8, -7, -6, -5, -4, -3,
      -2, -1, 0,
    ],
    finalStreak: {
      current_streak: 19,
      longest_streak: 19,
      is_at_risk: false,
      streak_start_date_offset: -18,
      last_attended_week_offset: 0,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -18, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -17, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -16, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -15, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -14, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -13, streak_value: 6 },
      { event_type: 'STREAK_ACTIVE', week_offset: -12, streak_value: 7 },
      { event_type: 'STREAK_ACTIVE', week_offset: -11, streak_value: 8 },
      { event_type: 'STREAK_ACTIVE', week_offset: -10, streak_value: 9 },
      { event_type: 'STREAK_ACTIVE', week_offset: -9, streak_value: 10 },
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 11 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 12 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 13 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 14 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 15 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 16 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 17 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 18 },
      { event_type: 'STREAK_ACTIVE', week_offset: 0, streak_value: 19 },
    ],
  },
  {
    key: '21_week',
    email: 'streak-test-21-week@prontotest.com',
    attendedWeekOffsets: [
      -20, -19, -18, -17, -16, -15, -14, -13, -12, -11, -10, -9, -8, -7, -6, -5,
      -4, -3, -2, -1, 0,
    ],
    finalStreak: {
      current_streak: 21,
      longest_streak: 21,
      is_at_risk: false,
      streak_start_date_offset: -20,
      last_attended_week_offset: 0,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -20, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -19, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -18, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -17, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -16, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -15, streak_value: 6 },
      { event_type: 'STREAK_ACTIVE', week_offset: -14, streak_value: 7 },
      { event_type: 'STREAK_ACTIVE', week_offset: -13, streak_value: 8 },
      { event_type: 'STREAK_ACTIVE', week_offset: -12, streak_value: 9 },
      { event_type: 'STREAK_ACTIVE', week_offset: -11, streak_value: 10 },
      { event_type: 'STREAK_ACTIVE', week_offset: -10, streak_value: 11 },
      { event_type: 'STREAK_ACTIVE', week_offset: -9, streak_value: 12 },
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 13 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 14 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 15 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 16 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 17 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 18 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 19 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 20 },
      { event_type: 'STREAK_ACTIVE', week_offset: 0, streak_value: 21 },
    ],
  },
  {
    key: 'streak_lost_after_3',
    email: 'streak-test-streak-lost-after-3@prontotest.com',
    attendedWeekOffsets: [-5, -4, -3],
    finalStreak: {
      current_streak: 0,
      longest_streak: 3,
      is_at_risk: false,
      streak_start_date_offset: null,
      last_attended_week_offset: -3,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 3 },
      { event_type: 'STREAK_FROZEN', week_offset: -2, streak_value: 3 },
      { event_type: 'STREAK_LOST', week_offset: -1, streak_value: 0 },
    ],
  },
  {
    key: 'frozen_at_4_will_flip_to_5',
    email: 'streak-test-frozen-at-4-will-flip-to-5@prontotest.com',
    attendedWeekOffsets: [-4, -3, -2, -1],
    usesLiveProgressionOffsets: true,
    finalStreak: {
      current_streak: 4,
      longest_streak: 4,
      is_at_risk: true,
      streak_start_date_offset: -4,
      last_attended_week_offset: -1,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 4 },
      { event_type: 'STREAK_FROZEN', week_offset: 0, streak_value: 4 },
    ],
  },
  {
    key: 'frozen_at_9_will_flip_to_10',
    email: 'streak-test-frozen-at-9-will-flip-to-10@prontotest.com',
    attendedWeekOffsets: [-9, -8, -7, -6, -5, -4, -3, -2, -1],
    usesLiveProgressionOffsets: true,
    finalStreak: {
      current_streak: 9,
      longest_streak: 9,
      is_at_risk: true,
      streak_start_date_offset: -9,
      last_attended_week_offset: -1,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -9, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 6 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 7 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 8 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 9 },
      { event_type: 'STREAK_FROZEN', week_offset: 0, streak_value: 9 },
    ],
  },
  {
    key: 'frozen_at_14_will_flip_to_15',
    email: 'streak-test-frozen-at-14-will-flip-to-15@prontotest.com',
    attendedWeekOffsets: [
      -14, -13, -12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2, -1,
    ],
    usesLiveProgressionOffsets: true,
    finalStreak: {
      current_streak: 14,
      longest_streak: 14,
      is_at_risk: true,
      streak_start_date_offset: -14,
      last_attended_week_offset: -1,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -14, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -13, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -12, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -11, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -10, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -9, streak_value: 6 },
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 7 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 8 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 9 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 10 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 11 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 12 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 13 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 14 },
      { event_type: 'STREAK_FROZEN', week_offset: 0, streak_value: 14 },
    ],
  },
  {
    key: 'frozen_at_19_will_flip_to_20',
    email: 'streak-test-frozen-at-19-will-flip-to-20@prontotest.com',
    attendedWeekOffsets: [
      -19, -18, -17, -16, -15, -14, -13, -12, -11, -10, -9, -8, -7, -6, -5, -4,
      -3, -2, -1,
    ],
    usesLiveProgressionOffsets: true,
    finalStreak: {
      current_streak: 19,
      longest_streak: 19,
      is_at_risk: true,
      streak_start_date_offset: -19,
      last_attended_week_offset: -1,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -19, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -18, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -17, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -16, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -15, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -14, streak_value: 6 },
      { event_type: 'STREAK_ACTIVE', week_offset: -13, streak_value: 7 },
      { event_type: 'STREAK_ACTIVE', week_offset: -12, streak_value: 8 },
      { event_type: 'STREAK_ACTIVE', week_offset: -11, streak_value: 9 },
      { event_type: 'STREAK_ACTIVE', week_offset: -10, streak_value: 10 },
      { event_type: 'STREAK_ACTIVE', week_offset: -9, streak_value: 11 },
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 12 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 13 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 14 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 15 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 16 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 17 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 18 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 19 },
      { event_type: 'STREAK_FROZEN', week_offset: 0, streak_value: 19 },
    ],
  },
  {
    key: 'ended_long_history_will_restart',
    email: 'streak-test-ended-long-history-will-restart@prontotest.com',
    attendedWeekOffsets: [-9, -8, -7, -6, -5, -4],
    finalStreak: {
      current_streak: 0,
      longest_streak: 6,
      is_at_risk: false,
      streak_start_date_offset: null,
      last_attended_week_offset: -4,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -9, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 6 },
      { event_type: 'STREAK_FROZEN', week_offset: -3, streak_value: 6 },
      { event_type: 'STREAK_LOST', week_offset: -2, streak_value: 0 },
    ],
  },
  {
    key: 'active_at_4_will_extend_to_5',
    email: 'streak-test-active-at-4-will-extend-to-5@prontotest.com',
    attendedWeekOffsets: [-3, -2, -1, 0],
    usesLiveProgressionOffsets: true,
    finalStreak: {
      current_streak: 4,
      longest_streak: 4,
      is_at_risk: false,
      streak_start_date_offset: -3,
      last_attended_week_offset: 0,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: 0, streak_value: 4 },
    ],
  },
  {
    key: 'active_at_9_will_extend_to_10',
    email: 'streak-test-active-at-9-will-extend-to-10@prontotest.com',
    attendedWeekOffsets: [-8, -7, -6, -5, -4, -3, -2, -1, 0],
    usesLiveProgressionOffsets: true,
    finalStreak: {
      current_streak: 9,
      longest_streak: 9,
      is_at_risk: false,
      streak_start_date_offset: -8,
      last_attended_week_offset: 0,
    },
    events: [
      { event_type: 'STREAK_ACTIVE', week_offset: -8, streak_value: 1 },
      { event_type: 'STREAK_ACTIVE', week_offset: -7, streak_value: 2 },
      { event_type: 'STREAK_ACTIVE', week_offset: -6, streak_value: 3 },
      { event_type: 'STREAK_ACTIVE', week_offset: -5, streak_value: 4 },
      { event_type: 'STREAK_ACTIVE', week_offset: -4, streak_value: 5 },
      { event_type: 'STREAK_ACTIVE', week_offset: -3, streak_value: 6 },
      { event_type: 'STREAK_ACTIVE', week_offset: -2, streak_value: 7 },
      { event_type: 'STREAK_ACTIVE', week_offset: -1, streak_value: 8 },
      { event_type: 'STREAK_ACTIVE', week_offset: 0, streak_value: 9 },
    ],
  },
];

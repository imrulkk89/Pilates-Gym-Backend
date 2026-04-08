import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, UserStreakEventType } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { buildUserStreak } from 'test/factories';
import { mockPrismaService } from 'test/utils/mock-providers';
import { freezeTime } from 'test/utils/freeze-time';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { StreakService } from './streak.service';

// Frozen to a Monday so ISO week math is predictable
const FROZEN_NOW = '2030-01-07T06:00:00.000Z';
// Monday of the frozen week in UTC
const CURRENT_MONDAY = new Date('2030-01-07T00:00:00.000Z');
// Previous Monday
const PREVIOUS_MONDAY = new Date('2029-12-31T00:00:00.000Z');
// Two Mondays ago
const TWO_WEEKS_AGO_MONDAY = new Date('2029-12-24T00:00:00.000Z');
// Three Mondays ago
const THREE_WEEKS_AGO_MONDAY = new Date('2029-12-17T00:00:00.000Z');

const STUDIO_TIMEZONE = 'UTC';
const COHORT_STUDIO_ID = 'studio-cohort-1';

const cohortWhere = {
  user: {
    subscription: {
      studio_id: COHORT_STUDIO_ID,
      status: { not: SubscriptionStatus.CANCELED },
    },
  },
};

describe('StreakService', () => {
  let service: StreakService;
  let prismaService: DeepMockProxy<PrismaClient>;

  freezeTime(FROZEN_NOW);

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [StreakService, mockPrismaService()],
    }).compile();

    service = module.get(StreakService);
    prismaService = module.get(PrismaService);

    (prismaService.$transaction as unknown as jest.Mock).mockImplementation(
      (ops: Promise<unknown>[]) => Promise.all(ops),
    );
  });

  describe('getStreakData', () => {
    it('returns empty state when no streak record exists', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(null);
      prismaService.activity.count.mockResolvedValue(0);

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('empty');
      expect(result.current_streak).toBe(0);
      expect(result.longest_streak).toBe(0);
      expect(result.is_at_risk).toBe(false);
      expect(result.show_streak).toBe(false);
      expect(result.achievement_tier).toBe('none');
      expect(result.next_tier).toBe('spark');
      expect(result.weeks_until_next_tier).toBe(1);
      expect(result.milestone_subtitle).toBeNull();
    });

    it('returns active state when current_streak >= 1 and not at_risk', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 4, is_at_risk: false }),
      );
      prismaService.activity.count.mockResolvedValue(10);

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('active');
      expect(result.current_streak).toBe(4);
      expect(result.show_streak).toBe(true);
      expect(result.achievement_tier).toBe('spark');
      expect(result.next_tier).toBe('habit');
      expect(result.weeks_until_next_tier).toBe(1);
      expect(result.milestone_subtitle).toBe(
        '1 more week to build Pilates into a life-changing Habit.',
      );
      expect(result.message.title).toBe("You're on a 4-week streak");
      expect(result.message.subtitle).toBe('Great consistency.');
    });

    it('uses starter message copy when current_streak is 1 (first week of run)', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 1, is_at_risk: false }),
      );
      prismaService.activity.count.mockResolvedValue(5);

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('active');
      expect(result.achievement_tier).toBe('spark');
      expect(result.next_tier).toBe('habit');
      expect(result.weeks_until_next_tier).toBe(4);
      expect(result.milestone_subtitle).toBe(
        '4 more weeks to build Pilates into a life-changing Habit.',
      );
      expect(result.message.title).toBe("You've started a streak!");
      expect(result.message.subtitle).toBe(
        'One class this week keeps it going.',
      );
    });

    it('returns at_risk state when is_at_risk is true', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 3, is_at_risk: true }),
      );
      prismaService.activity.count.mockResolvedValue(5);

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('at_risk');
      expect(result.is_at_risk).toBe(true);
      expect(result.achievement_tier).toBe('spark');
      expect(result.next_tier).toBe('habit');
      expect(result.weeks_until_next_tier).toBe(2);
      expect(result.milestone_subtitle).toBe(
        '2 more weeks to build Pilates into a life-changing Habit.',
      );
    });

    it('returns ended state when current_streak is 0 but longest_streak > 0', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({
          current_streak: 0,
          longest_streak: 5,
          is_at_risk: false,
        }),
      );
      prismaService.activity.count.mockResolvedValue(8);

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('ended');
      expect(result.current_streak).toBe(0);
      expect(result.longest_streak).toBe(5);
      expect(result.achievement_tier).toBe('none');
      expect(result.next_tier).toBe('spark');
      expect(result.weeks_until_next_tier).toBe(1);
      expect(result.milestone_subtitle).toBeNull();
      expect(result.message.subtitle).toBe('Your longest streak was 5 weeks.');
    });

    it('uses singular week in ended subtitle when longest_streak is 1', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({
          current_streak: 0,
          longest_streak: 1,
          is_at_risk: false,
        }),
      );
      prismaService.activity.count.mockResolvedValue(5);

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('ended');
      expect(result.message.subtitle).toBe('Your longest streak was 1 week.');
      expect(result.achievement_tier).toBe('none');
      expect(result.next_tier).toBe('spark');
      expect(result.milestone_subtitle).toBeNull();
    });

    it('returns ritual tier and milestone toward Lifestyle for long active streak', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 15, is_at_risk: false }),
      );
      prismaService.activity.count.mockResolvedValue(15);

      const result = await service.getStreakData('user-1');

      expect(result.achievement_tier).toBe('ritual');
      expect(result.next_tier).toBe('lifestyle');
      expect(result.weeks_until_next_tier).toBe(5);
      expect(result.milestone_subtitle).toBe(
        '5 more weeks to build Pilates into a life-changing Lifestyle.',
      );
    });

    it('returns lifestyle tier with no next milestone at max tier', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 22, is_at_risk: false }),
      );
      prismaService.activity.count.mockResolvedValue(22);

      const result = await service.getStreakData('user-1');

      expect(result.achievement_tier).toBe('lifestyle');
      expect(result.next_tier).toBeNull();
      expect(result.weeks_until_next_tier).toBeNull();
      expect(result.milestone_subtitle).toBeNull();
    });

    it('returns habit tier with milestone toward Ritual', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 7, is_at_risk: false }),
      );
      prismaService.activity.count.mockResolvedValue(10);

      const result = await service.getStreakData('user-1');

      expect(result.achievement_tier).toBe('habit');
      expect(result.next_tier).toBe('ritual');
      expect(result.weeks_until_next_tier).toBe(3);
      expect(result.milestone_subtitle).toBe(
        '3 more weeks to build Pilates into a life-changing Ritual.',
      );
    });

    it('sets show_streak false when fewer than 3 BOOKING_ATTENDED activities', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 2 }),
      );
      prismaService.activity.count.mockResolvedValue(2);

      const result = await service.getStreakData('user-1');

      expect(result.show_streak).toBe(false);
    });

    it('sets show_streak true when exactly 3 BOOKING_ATTENDED activities', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 1 }),
      );
      prismaService.activity.count.mockResolvedValue(3);

      const result = await service.getStreakData('user-1');

      expect(result.show_streak).toBe(true);
    });

    it('returns streak_start_date as ISO string when set', async () => {
      const startDate = new Date('2029-12-17T00:00:00.000Z');
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ streak_start_date: startDate }),
      );
      prismaService.activity.count.mockResolvedValue(5);

      const result = await service.getStreakData('user-1');

      expect(result.streak_start_date).toBe(startDate.toISOString());
    });
  });

  describe('handleClassAttended', () => {
    it('creates a new streak record when no record exists', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(null);
      const created = buildUserStreak({
        current_streak: 1,
        longest_streak: 1,
        streak_start_date: CURRENT_MONDAY,
        last_attended_week: CURRENT_MONDAY,
      });
      prismaService.userStreak.create.mockResolvedValue(created);
      prismaService.userStreakEvent.create.mockResolvedValue({} as any);

      await service.handleClassAttended('user-1', STUDIO_TIMEZONE);

      expect(prismaService.userStreak.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          user_id: 'user-1',
          current_streak: 1,
          longest_streak: 1,
          is_at_risk: false,
        }),
      });
      expect(prismaService.userStreakEvent.create).toHaveBeenCalledWith({
        data: {
          user_id: 'user-1',
          event_type: UserStreakEventType.STREAK_STARTED,
          streak_value: 1,
          week_date: CURRENT_MONDAY,
        },
      });
    });

    it('returns existing record unchanged when already attended this week', async () => {
      const existing = buildUserStreak({ last_attended_week: CURRENT_MONDAY });
      prismaService.userStreak.findUnique.mockResolvedValue(existing);

      const result = await service.handleClassAttended('user-1', STUDIO_TIMEZONE);

      expect(result).toBe(existing);
      expect(prismaService.userStreak.update).not.toHaveBeenCalled();
    });

    it('extends streak by 1 when gap is exactly 1 week', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({
          current_streak: 3,
          longest_streak: 5,
          last_attended_week: PREVIOUS_MONDAY,
          streak_start_date: THREE_WEEKS_AGO_MONDAY,
          is_at_risk: false,
        }),
      );
      prismaService.userStreak.update.mockResolvedValue(
        buildUserStreak({ current_streak: 4 }),
      );
      prismaService.userStreakEvent.create.mockResolvedValue({} as any);

      await service.handleClassAttended('user-1', STUDIO_TIMEZONE);

      expect(prismaService.userStreak.update).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
        data: expect.objectContaining({
          current_streak: 4,
          longest_streak: 5,
          last_attended_week: CURRENT_MONDAY,
          is_at_risk: false,
          first_notified_at: null,
          second_notified_at: null,
        }),
      });
      expect(prismaService.userStreakEvent.create).toHaveBeenCalledWith({
        data: {
          user_id: 'user-1',
          event_type: UserStreakEventType.STREAK_EXTENDED,
          streak_value: 4,
          week_date: CURRENT_MONDAY,
        },
      });
    });

    it('extends streak when gap is 2 weeks and is_at_risk is true (grace period)', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({
          current_streak: 3,
          longest_streak: 5,
          last_attended_week: TWO_WEEKS_AGO_MONDAY,
          is_at_risk: true,
        }),
      );
      prismaService.userStreak.update.mockResolvedValue(
        buildUserStreak({ current_streak: 4 }),
      );
      prismaService.userStreakEvent.create.mockResolvedValue({} as any);

      await service.handleClassAttended('user-1', STUDIO_TIMEZONE);

      expect(prismaService.userStreak.update).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
        data: expect.objectContaining({
          current_streak: 4,
          is_at_risk: false,
          first_notified_at: null,
          second_notified_at: null,
        }),
      });
      expect(prismaService.userStreakEvent.create).toHaveBeenCalledWith({
        data: {
          user_id: 'user-1',
          event_type: UserStreakEventType.STREAK_RESTORED,
          streak_value: 4,
          week_date: CURRENT_MONDAY,
        },
      });
    });

    it('starts a new streak when gap is 2 weeks and is_at_risk is false', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({
          current_streak: 3,
          longest_streak: 5,
          last_attended_week: TWO_WEEKS_AGO_MONDAY,
          is_at_risk: false,
        }),
      );
      prismaService.userStreak.update.mockResolvedValue(
        buildUserStreak({ current_streak: 1 }),
      );
      prismaService.userStreakEvent.create.mockResolvedValue({} as any);

      await service.handleClassAttended('user-1', STUDIO_TIMEZONE);

      expect(prismaService.userStreak.update).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
        data: expect.objectContaining({
          current_streak: 1,
          streak_start_date: CURRENT_MONDAY,
          is_at_risk: false,
        }),
      });
      expect(prismaService.userStreakEvent.create).toHaveBeenCalledWith({
        data: {
          user_id: 'user-1',
          event_type: UserStreakEventType.STREAK_STARTED,
          streak_value: 1,
          week_date: CURRENT_MONDAY,
        },
      });
    });

    it('starts a new streak when gap is greater than 2 weeks', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({
          current_streak: 5,
          longest_streak: 8,
          last_attended_week: THREE_WEEKS_AGO_MONDAY,
          is_at_risk: false,
        }),
      );
      prismaService.userStreak.update.mockResolvedValue(
        buildUserStreak({ current_streak: 1 }),
      );
      prismaService.userStreakEvent.create.mockResolvedValue({} as any);

      await service.handleClassAttended('user-1', STUDIO_TIMEZONE);

      expect(prismaService.userStreak.update).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
        data: expect.objectContaining({
          current_streak: 1,
          longest_streak: 8,
          streak_start_date: CURRENT_MONDAY,
        }),
      });
      expect(prismaService.userStreakEvent.create).toHaveBeenCalledWith({
        data: {
          user_id: 'user-1',
          event_type: UserStreakEventType.STREAK_STARTED,
          streak_value: 1,
          week_date: CURRENT_MONDAY,
        },
      });
    });

    it('updates longest_streak when new streak exceeds it', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({
          current_streak: 4,
          longest_streak: 4,
          last_attended_week: PREVIOUS_MONDAY,
          is_at_risk: false,
        }),
      );
      prismaService.userStreak.update.mockResolvedValue(
        buildUserStreak({ current_streak: 5, longest_streak: 5 }),
      );
      prismaService.userStreakEvent.create.mockResolvedValue({} as any);

      await service.handleClassAttended('user-1', STUDIO_TIMEZONE);

      expect(prismaService.userStreak.update).toHaveBeenCalledWith({
        where: { user_id: 'user-1' },
        data: expect.objectContaining({
          current_streak: 5,
          longest_streak: 5,
        }),
      });
      expect(prismaService.userStreakEvent.create).toHaveBeenCalledWith({
        data: {
          user_id: 'user-1',
          event_type: UserStreakEventType.STREAK_EXTENDED,
          streak_value: 5,
          week_date: CURRENT_MONDAY,
        },
      });
    });
  });

  describe('processWeeklyStreakCheck', () => {
    beforeEach(() => {
      prismaService.homeStudio.findUnique.mockResolvedValue({
        timezone: STUDIO_TIMEZONE,
      } as any);
    });

    it('returns empty and skips streak query when studio id is unknown', async () => {
      prismaService.homeStudio.findUnique.mockResolvedValue(null);

      const result = await service.processWeeklyStreakCheck('unknown-studio');

      expect(result).toEqual([]);
      expect(prismaService.userStreak.findMany).not.toHaveBeenCalled();
    });

    it('marks users at_risk when they missed exactly 1 week', async () => {
      const atRiskUser = buildUserStreak({
        id: 'streak-at-risk',
        user_id: 'user-2',
        current_streak: 3,
        last_attended_week: TWO_WEEKS_AGO_MONDAY,
        is_at_risk: false,
      });
      prismaService.userStreak.findMany.mockResolvedValue([atRiskUser]);
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      prismaService.userStreakEvent.createMany.mockResolvedValue({ count: 1 });

      const result = await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

      expect(prismaService.homeStudio.findUnique).toHaveBeenCalledWith({
        where: { id: COHORT_STUDIO_ID },
        select: { timezone: true },
      });
      expect(prismaService.userStreak.findMany).toHaveBeenCalledWith({
        where: {
          ...cohortWhere,
          last_attended_week: { lt: PREVIOUS_MONDAY },
          current_streak: { gt: 0 },
        },
      });
      expect(prismaService.userStreak.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['streak-at-risk'] } },
        data: {
          is_at_risk: true,
          first_notified_at: null,
          second_notified_at: null,
        },
      });
      expect(prismaService.userStreakEvent.createMany).toHaveBeenCalledWith({
        data: [
          {
            user_id: 'user-2',
            event_type: UserStreakEventType.STREAK_FROZEN,
            streak_value: 3,
            week_date: PREVIOUS_MONDAY,
          },
        ],
      });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('streak-at-risk');
    });

    it('resets streaks for users who missed 2 or more weeks', async () => {
      const lostUser = buildUserStreak({
        id: 'streak-lost',
        user_id: 'user-3',
        current_streak: 5,
        last_attended_week: THREE_WEEKS_AGO_MONDAY,
        is_at_risk: true,
      });
      prismaService.userStreak.findMany.mockResolvedValue([lostUser]);
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      prismaService.userStreakEvent.createMany.mockResolvedValue({ count: 1 });

      const result = await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

      expect(prismaService.userStreak.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['streak-lost'] } },
        data: {
          current_streak: 0,
          is_at_risk: false,
          streak_start_date: null,
        },
      });
      expect(prismaService.userStreakEvent.createMany).toHaveBeenCalledWith({
        data: [
          {
            user_id: 'user-3',
            event_type: UserStreakEventType.STREAK_LOST,
            streak_value: 0,
            week_date: PREVIOUS_MONDAY,
          },
        ],
      });
      expect(result).toHaveLength(0);
    });

    it('returns only newly at-risk users (not reset users)', async () => {
      const atRiskUser = buildUserStreak({
        id: 'streak-at-risk',
        last_attended_week: TWO_WEEKS_AGO_MONDAY,
        current_streak: 2,
      });
      const lostUser = buildUserStreak({
        id: 'streak-lost',
        user_id: 'user-2',
        last_attended_week: THREE_WEEKS_AGO_MONDAY,
        current_streak: 4,
      });
      prismaService.userStreak.findMany.mockResolvedValue([
        atRiskUser,
        lostUser,
      ]);
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      prismaService.userStreakEvent.createMany.mockResolvedValue({ count: 1 });

      const result = await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('streak-at-risk');
    });

    it('skips updateMany calls when no affected users', async () => {
      prismaService.userStreak.findMany.mockResolvedValue([]);

      const result = await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

      expect(prismaService.userStreak.updateMany).not.toHaveBeenCalled();
      expect(prismaService.userStreakEvent.createMany).not.toHaveBeenCalled();
      expect(result).toHaveLength(0);
    });
  });

  describe('getAtRiskUsers', () => {
    it('returns users with is_at_risk=true and first_notified_at=null for first level', async () => {
      const atRiskUser = buildUserStreak({ is_at_risk: true, first_notified_at: null });
      prismaService.userStreak.findMany.mockResolvedValue([atRiskUser]);

      const result = await service.getAtRiskUsers('first', COHORT_STUDIO_ID);

      expect(prismaService.userStreak.findMany).toHaveBeenCalledWith({
        where: {
          ...cohortWhere,
          is_at_risk: true,
          first_notified_at: null,
        },
      });
      expect(result).toHaveLength(1);
    });

    it('returns users with is_at_risk=true, first_notified_at set, second_notified_at=null for second level', async () => {
      const atRiskUser = buildUserStreak({
        is_at_risk: true,
        first_notified_at: new Date('2030-01-01T00:00:00.000Z'),
        second_notified_at: null,
      });
      prismaService.userStreak.findMany.mockResolvedValue([atRiskUser]);

      const result = await service.getAtRiskUsers('second', COHORT_STUDIO_ID);

      expect(prismaService.userStreak.findMany).toHaveBeenCalledWith({
        where: {
          ...cohortWhere,
          is_at_risk: true,
          first_notified_at: { not: null },
          second_notified_at: null,
        },
      });
      expect(result).toHaveLength(1);
    });
  });
});

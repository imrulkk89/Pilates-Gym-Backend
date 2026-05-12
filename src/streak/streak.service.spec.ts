import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, UserStreakEventType } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from 'src/prisma/prisma.service';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { buildUserStreak } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import { mockPrismaService } from 'test/utils/mock-providers';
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
      status: {
        notIn: [
          SubscriptionStatus.CANCELED,
          SubscriptionStatus.PAUSED,
          SubscriptionStatus.FUTURE,
        ],
      },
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

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('empty');
      expect(result.current_streak).toBe(0);
      expect(result.longest_streak).toBe(0);
      expect(result.is_at_risk).toBe(false);
    });

    it('returns active state when current_streak >= 1 and not at_risk', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 4, is_at_risk: false }),
      );

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('active');
      expect(result.current_streak).toBe(4);
      expect(result.message.title).toBe("You're on a 4-week streak");
      expect(result.message.subtitle).toBe('Great consistency.');
    });

    it('uses starter message copy when current_streak is 1 (first week of run)', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 1, is_at_risk: false }),
      );

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('active');
      expect(result.message.title).toBe("You've started a streak!");
      expect(result.message.subtitle).toBe(
        'One class this week keeps it going.',
      );
    });

    it('returns at_risk state when is_at_risk is true', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ current_streak: 3, is_at_risk: true }),
      );

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('at_risk');
      expect(result.is_at_risk).toBe(true);
    });

    it('returns ended state when current_streak is 0 but longest_streak > 0', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({
          current_streak: 0,
          longest_streak: 5,
          is_at_risk: false,
        }),
      );

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('ended');
      expect(result.current_streak).toBe(0);
      expect(result.longest_streak).toBe(5);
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

      const result = await service.getStreakData('user-1');

      expect(result.state).toBe('ended');
      expect(result.message.subtitle).toBe('Your longest streak was 1 week.');
    });

    it('returns streak_start_date as ISO string when set', async () => {
      const startDate = new Date('2029-12-17T00:00:00.000Z');
      prismaService.userStreak.findUnique.mockResolvedValue(
        buildUserStreak({ streak_start_date: startDate }),
      );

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
          event_type: UserStreakEventType.STREAK_ACTIVE,
          streak_value: 1,
          week_date: CURRENT_MONDAY,
        },
      });
    });

    it('returns existing record unchanged when already attended this week', async () => {
      const existing = buildUserStreak({ last_attended_week: CURRENT_MONDAY });
      prismaService.userStreak.findUnique.mockResolvedValue(existing);

      const result = await service.handleClassAttended(
        'user-1',
        STUDIO_TIMEZONE,
      );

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
          event_type: UserStreakEventType.STREAK_ACTIVE,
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
          event_type: UserStreakEventType.STREAK_ACTIVE,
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
          event_type: UserStreakEventType.STREAK_ACTIVE,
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
          event_type: UserStreakEventType.STREAK_ACTIVE,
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
          event_type: UserStreakEventType.STREAK_ACTIVE,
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

    it('excludes CANCELED, PAUSED, and FUTURE subscriptions from the cohort', async () => {
      prismaService.userStreak.findMany.mockResolvedValue([]);

      await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

      expect(prismaService.userStreak.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            user: {
              subscription: {
                studio_id: COHORT_STUDIO_ID,
                status: {
                  notIn: [
                    SubscriptionStatus.CANCELED,
                    SubscriptionStatus.PAUSED,
                    SubscriptionStatus.FUTURE,
                  ],
                },
              },
            },
          }),
        }),
      );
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

  describe('timezone handling', () => {
    // Derived from FROZEN_NOW = '2030-01-07T06:00:00.000Z' (Monday 06:00 UTC)
    //
    // Australia/Sydney — AEDT in January = UTC+11
    //   Mon 2030-01-07 00:00 AEDT  →  2030-01-06T13:00:00.000Z
    //   previousMonday             →  2029-12-30T13:00:00.000Z
    const SYDNEY_CURRENT_MONDAY = new Date('2030-01-06T13:00:00.000Z');
    const SYDNEY_PREVIOUS_MONDAY = new Date('2029-12-30T13:00:00.000Z');

    // America/New_York — EST in January = UTC-5
    //   Mon 2030-01-07 00:00 EST   →  2030-01-07T05:00:00.000Z
    //   previousMonday             →  2029-12-31T05:00:00.000Z
    const NY_CURRENT_MONDAY_EST = new Date('2030-01-07T05:00:00.000Z');
    const NY_PREVIOUS_MONDAY_EST = new Date('2029-12-31T05:00:00.000Z');

    describe('processWeeklyStreakCheck', () => {
      it('uses Australia/Sydney (AEDT, UTC+11) to compute Monday boundaries', async () => {
        prismaService.homeStudio.findUnique.mockResolvedValue({
          timezone: 'Australia/Sydney',
        } as any);
        prismaService.userStreak.findMany.mockResolvedValue([]);

        await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

        expect(prismaService.userStreak.findMany).toHaveBeenCalledWith({
          where: expect.objectContaining({
            last_attended_week: { lt: SYDNEY_PREVIOUS_MONDAY },
          }),
        });
      });

      it('uses America/New_York (EST, UTC-5) to compute Monday boundaries', async () => {
        prismaService.homeStudio.findUnique.mockResolvedValue({
          timezone: 'America/New_York',
        } as any);
        prismaService.userStreak.findMany.mockResolvedValue([]);

        await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

        expect(prismaService.userStreak.findMany).toHaveBeenCalledWith({
          where: expect.objectContaining({
            last_attended_week: { lt: NY_PREVIOUS_MONDAY_EST },
          }),
        });
      });

      it('accounts for DST: America/New_York shifts to EDT (UTC-4) in summer', async () => {
        // 2030-07-08 is a Tuesday... actually Jul 1 is Mon, Jul 8 is Mon
        // Mon 2030-07-08 06:00 UTC → Mon 2030-07-08 02:00 EDT
        // Mon 2030-07-08 00:00 EDT → 2030-07-08T04:00:00.000Z
        // previousMonday           → 2030-07-01T04:00:00.000Z
        jest.setSystemTime(new Date('2030-07-08T06:00:00.000Z'));
        prismaService.homeStudio.findUnique.mockResolvedValue({
          timezone: 'America/New_York',
        } as any);
        prismaService.userStreak.findMany.mockResolvedValue([]);

        await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

        expect(prismaService.userStreak.findMany).toHaveBeenCalledWith({
          where: expect.objectContaining({
            last_attended_week: { lt: new Date('2030-07-01T04:00:00.000Z') },
          }),
        });
      });

      it('Sydney and UTC produce different previousMonday values for the same instant', async () => {
        // UTC previousMonday = 2029-12-31T00:00:00.000Z (11 h earlier than Sydney's)
        prismaService.homeStudio.findUnique.mockResolvedValue({
          timezone: 'Australia/Sydney',
        } as any);
        prismaService.userStreak.findMany.mockResolvedValue([]);

        await service.processWeeklyStreakCheck(COHORT_STUDIO_ID);

        const call = (prismaService.userStreak.findMany as jest.Mock).mock
          .calls[0][0];
        const actualPreviousMonday: Date = call.where.last_attended_week.lt;
        expect(actualPreviousMonday).toEqual(SYDNEY_PREVIOUS_MONDAY);
        expect(actualPreviousMonday).not.toEqual(PREVIOUS_MONDAY); // UTC previousMonday
      });
    });

    describe('handleClassAttended', () => {
      it('stores timezone-adjusted Monday for Australia/Sydney (AEDT, UTC+11)', async () => {
        prismaService.userStreak.findUnique.mockResolvedValue(null);
        prismaService.userStreak.create.mockResolvedValue(
          buildUserStreak({ current_streak: 1 }),
        );
        prismaService.userStreakEvent.create.mockResolvedValue({} as any);

        await service.handleClassAttended('user-1', 'Australia/Sydney');

        expect(prismaService.userStreak.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            last_attended_week: SYDNEY_CURRENT_MONDAY,
            streak_start_date: SYDNEY_CURRENT_MONDAY,
          }),
        });
      });

      it('stores timezone-adjusted Monday for America/New_York (EST, UTC-5)', async () => {
        prismaService.userStreak.findUnique.mockResolvedValue(null);
        prismaService.userStreak.create.mockResolvedValue(
          buildUserStreak({ current_streak: 1 }),
        );
        prismaService.userStreakEvent.create.mockResolvedValue({} as any);

        await service.handleClassAttended('user-1', 'America/New_York');

        expect(prismaService.userStreak.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            last_attended_week: NY_CURRENT_MONDAY_EST,
            streak_start_date: NY_CURRENT_MONDAY_EST,
          }),
        });
      });

      it('cross-day east: Sunday 22:00 UTC is already Monday in Australia/Sydney', async () => {
        // 2030-01-06T22:00:00.000Z = Mon 2030-01-07 09:00 AEDT
        // Sydney currentMonday     = 2030-01-06T13:00:00.000Z (same as SYDNEY_CURRENT_MONDAY)
        jest.setSystemTime(new Date('2030-01-06T22:00:00.000Z'));
        prismaService.userStreak.findUnique.mockResolvedValue(null);
        prismaService.userStreak.create.mockResolvedValue(
          buildUserStreak({ current_streak: 1 }),
        );
        prismaService.userStreakEvent.create.mockResolvedValue({} as any);

        await service.handleClassAttended('user-1', 'Australia/Sydney');

        expect(prismaService.userStreak.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            last_attended_week: SYDNEY_CURRENT_MONDAY,
          }),
        });
      });

      it('cross-day west: Monday 03:00 UTC is still Sunday in America/New_York — uses Dec 31 Monday (one week behind Jan 7)', async () => {
        // 2030-01-07T03:00:00.000Z = Sun 2030-01-06 22:00 EST
        // startOfISOWeek(Sun Jan 6) = Mon Dec 31, 2029
        // NY currentMonday         = Mon 2029-12-31 00:00 EST = 2029-12-31T05:00:00.000Z
        jest.setSystemTime(new Date('2030-01-07T03:00:00.000Z'));
        prismaService.userStreak.findUnique.mockResolvedValue(null);
        prismaService.userStreak.create.mockResolvedValue(
          buildUserStreak({ current_streak: 1 }),
        );
        prismaService.userStreakEvent.create.mockResolvedValue({} as any);

        await service.handleClassAttended('user-1', 'America/New_York');

        expect(prismaService.userStreak.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            last_attended_week: new Date('2029-12-31T05:00:00.000Z'),
            streak_start_date: new Date('2029-12-31T05:00:00.000Z'),
          }),
        });
      });

      it('same-week idempotency uses timezone-adjusted Monday (Australia/Sydney)', async () => {
        // last_attended_week matches Sydney's currentMonday → no-op
        const existing = buildUserStreak({
          last_attended_week: SYDNEY_CURRENT_MONDAY,
        });
        prismaService.userStreak.findUnique.mockResolvedValue(existing);

        const result = await service.handleClassAttended(
          'user-1',
          'Australia/Sydney',
        );

        expect(result).toBe(existing);
        expect(prismaService.userStreak.update).not.toHaveBeenCalled();
      });
    });
  });

  describe('getAtRiskUsers', () => {
    it('queries with is_at_risk=true and second_notified_at=null (no first_notified_at gate)', async () => {
      const atRiskUser = buildUserStreak({
        is_at_risk: true,
        first_notified_at: null,
        second_notified_at: null,
      });
      prismaService.userStreak.findMany.mockResolvedValue([atRiskUser]);
      prismaService.homeStudio.findUnique.mockResolvedValue({
        timezone: STUDIO_TIMEZONE,
      } as any);
      prismaService.booking.findMany.mockResolvedValue([]);

      const result = await service.getAtRiskUsers(
        COHORT_STUDIO_ID,
        STUDIO_TIMEZONE,
      );

      expect(prismaService.userStreak.findMany).toHaveBeenCalledWith({
        where: {
          ...cohortWhere,
          is_at_risk: true,
          second_notified_at: null,
        },
      });
      expect(result).toHaveLength(1);
    });

    it('excludes users who have a booking at the home studio this week', async () => {
      const bookedUser = buildUserStreak({
        user_id: 'u-booked',
        is_at_risk: true,
      });
      const unbookedUser = buildUserStreak({
        user_id: 'u-free',
        is_at_risk: true,
      });
      prismaService.userStreak.findMany.mockResolvedValue([
        bookedUser,
        unbookedUser,
      ]);
      prismaService.homeStudio.findUnique.mockResolvedValue({
        timezone: STUDIO_TIMEZONE,
      } as any);
      prismaService.booking.findMany.mockResolvedValue([
        { user_id: 'u-booked' },
      ] as any);

      const result = await service.getAtRiskUsers(
        COHORT_STUDIO_ID,
        STUDIO_TIMEZONE,
      );

      expect(result).toHaveLength(1);
      expect(result[0].user_id).toBe('u-free');
    });

    it('returns all users when none have a booking this week', async () => {
      const user1 = buildUserStreak({ user_id: 'u-1', is_at_risk: true });
      const user2 = buildUserStreak({ user_id: 'u-2', is_at_risk: true });
      prismaService.userStreak.findMany.mockResolvedValue([user1, user2]);
      prismaService.homeStudio.findUnique.mockResolvedValue({
        timezone: STUDIO_TIMEZONE,
      } as any);
      prismaService.booking.findMany.mockResolvedValue([]);

      const result = await service.getAtRiskUsers(
        COHORT_STUDIO_ID,
        STUDIO_TIMEZONE,
      );

      expect(result).toHaveLength(2);
    });

    it('includes users who had no first notification (booking was cancelled after Monday skip)', async () => {
      const neverNotified = buildUserStreak({
        user_id: 'u-never-notified',
        is_at_risk: true,
        first_notified_at: null,
        second_notified_at: null,
      });
      prismaService.userStreak.findMany.mockResolvedValue([neverNotified]);
      prismaService.homeStudio.findUnique.mockResolvedValue({
        timezone: STUDIO_TIMEZONE,
      } as any);
      prismaService.booking.findMany.mockResolvedValue([]);

      const result = await service.getAtRiskUsers(
        COHORT_STUDIO_ID,
        STUDIO_TIMEZONE,
      );

      expect(result).toHaveLength(1);
    });
  });

  describe('filterUsersWithoutBookingThisWeek', () => {
    it('returns an empty array when given an empty user list', async () => {
      const result = await service.filterUsersWithoutBookingThisWeek(
        COHORT_STUDIO_ID,
        STUDIO_TIMEZONE,
        [],
      );
      expect(prismaService.booking.findMany).not.toHaveBeenCalled();
      expect(result).toHaveLength(0);
    });

    it('excludes users with a non-waitlist, non-deleted booking this week', async () => {
      const booked = buildUserStreak({ user_id: 'u-booked' });
      const free = buildUserStreak({ user_id: 'u-free' });
      prismaService.booking.findMany.mockResolvedValue([
        { user_id: 'u-booked' },
      ] as any);

      const result = await service.filterUsersWithoutBookingThisWeek(
        COHORT_STUDIO_ID,
        STUDIO_TIMEZONE,
        [booked, free],
      );

      expect(result).toHaveLength(1);
      expect(result[0].user_id).toBe('u-free');
    });

    it('queries booking.findMany with correct studio_id, deleted_at, waitlist, and week range', async () => {
      const user = buildUserStreak({ user_id: 'u-1' });
      prismaService.booking.findMany.mockResolvedValue([]);

      await service.filterUsersWithoutBookingThisWeek(
        COHORT_STUDIO_ID,
        STUDIO_TIMEZONE,
        [user],
      );

      expect(prismaService.booking.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            user_id: { in: ['u-1'] },
            studio_id: COHORT_STUDIO_ID,
            deleted_at: null,
            NOT: { is_waitlist: true },
          }),
        }),
      );
    });
  });

  describe('userHasScheduledBookingThisWeek', () => {
    it('returns false when the user has no booking this week', async () => {
      prismaService.homeStudio.findUnique.mockResolvedValue({
        timezone: STUDIO_TIMEZONE,
      } as any);
      prismaService.booking.findMany.mockResolvedValue([]);

      const result = await service.userHasScheduledBookingThisWeek(
        'u-1',
        COHORT_STUDIO_ID,
      );

      expect(result).toBe(false);
    });

    it('returns true when the user has a qualifying booking this week', async () => {
      prismaService.homeStudio.findUnique.mockResolvedValue({
        timezone: STUDIO_TIMEZONE,
      } as any);
      prismaService.booking.findMany.mockResolvedValue([
        { user_id: 'u-1' },
      ] as any);

      const result = await service.userHasScheduledBookingThisWeek(
        'u-1',
        COHORT_STUDIO_ID,
      );

      expect(result).toBe(true);
    });

    it('returns false when the studio has no timezone configured', async () => {
      prismaService.homeStudio.findUnique.mockResolvedValue({
        timezone: null,
      } as any);

      const result = await service.userHasScheduledBookingThisWeek(
        'u-1',
        COHORT_STUDIO_ID,
      );

      expect(result).toBe(false);
      expect(prismaService.booking.findMany).not.toHaveBeenCalled();
    });
  });
});

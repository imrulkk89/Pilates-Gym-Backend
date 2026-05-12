import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { PrismaService } from 'src/prisma/prisma.service';
import { buildUserStreak } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import {
  mockConfigService,
  mockPrismaService,
  mockStreakService,
} from 'test/utils/mock-providers';
import { StreakCronService } from './streak-cron.service';
import { StreakService } from './streak.service';

const QUEUE_TOKEN = getQueueToken('streak-notifications');

/** Monday 2030-01-07 08:00:00 UTC — triggers Monday window for UTC studios. */
const MONDAY_WINDOW = '2030-01-07T08:00:00.000Z';
/** Thursday 2030-01-10 08:00:00 UTC — triggers Thursday window for UTC studios. */
const THURSDAY_WINDOW = '2030-01-10T08:00:00.000Z';
/** Monday 2030-01-07 06:00:00 UTC — outside any window. */
const OUTSIDE_WINDOW = '2030-01-07T06:00:00.000Z';
/**
 * Monday 2030-01-07 13:00:00 UTC — Monday 08:00 EST (UTC-5, US winter).
 * NY hits the Mon 08:00–08:59 local window here; UTC studios at the same tick
 * are already past their local 8th hour on that calendar date.
 */
const NY_MONDAY_WINDOW = '2030-01-07T13:00:00.000Z';
/** Thursday 2030-01-10 13:00:00 UTC — Thursday 08:00 EST (UTC-5, US winter). */
const NY_THURSDAY_WINDOW = '2030-01-10T13:00:00.000Z';

const UTC_STUDIO = { id: 'studio-1', timezone: 'UTC' };
const AEST_STUDIO = { id: 'studio-2', timezone: 'Australia/Sydney' };
const NY_STUDIO = { id: 'studio-3', timezone: 'America/New_York' };

function buildModule() {
  return async (): Promise<TestingModule> => {
    return Test.createTestingModule({
      providers: [
        StreakCronService,
        mockStreakService(),
        mockPrismaService(),
        mockConfigService({
          get: jest.fn().mockReturnValue('true'),
        }),
        {
          provide: QUEUE_TOKEN,
          useValue: { addBulk: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();
  };
}

describe('StreakCronService', () => {
  let service: StreakCronService;
  let streakService: jest.Mocked<StreakService>;
  let prismaService: DeepMockProxy<PrismaClient>;
  let notifyQueue: { addBulk: jest.Mock };

  describe('handleStreakTick — Monday window (UTC studio)', () => {
    freezeTime(MONDAY_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      notifyQueue = module.get(QUEUE_TOKEN);

      prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
      prismaService.$executeRaw.mockResolvedValue(1 as any);
      prismaService.homeStudio.findMany.mockResolvedValue([UTC_STUDIO] as any);
    });

    it('calls processWeeklyStreakCheck for the studio', async () => {
      streakService.processWeeklyStreakCheck.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(streakService.processWeeklyStreakCheck).toHaveBeenCalledWith(
        UTC_STUDIO.id,
      );
    });

    it('enqueues first-notify jobs for at-risk users', async () => {
      const user1 = buildUserStreak({ user_id: 'u-1', is_at_risk: true });
      const user2 = buildUserStreak({ user_id: 'u-2', is_at_risk: true });
      streakService.processWeeklyStreakCheck.mockResolvedValue([user1, user2]);
      streakService.filterUsersWithoutBookingThisWeek.mockResolvedValue([
        user1,
        user2,
      ]);

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          name: 'first-notify',
          data: { userId: 'u-1', studioId: UTC_STUDIO.id, timezone: UTC_STUDIO.timezone },
        }),
        expect.objectContaining({
          name: 'first-notify',
          data: { userId: 'u-2', studioId: UTC_STUDIO.id, timezone: UTC_STUDIO.timezone },
        }),
      ]);
    });

    it('suppresses first-notify for users who have a booking this week', async () => {
      const user1 = buildUserStreak({ user_id: 'u-1', is_at_risk: true });
      const user2 = buildUserStreak({ user_id: 'u-2', is_at_risk: true });
      streakService.processWeeklyStreakCheck.mockResolvedValue([user1, user2]);
      // u-1 has a booking — only u-2 gets through the filter
      streakService.filterUsersWithoutBookingThisWeek.mockResolvedValue([
        user2,
      ]);

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          name: 'first-notify',
          data: expect.objectContaining({ userId: 'u-2' }),
        }),
      ]);
    });

    it('does not enqueue when all at-risk users have a booking this week', async () => {
      const user1 = buildUserStreak({ user_id: 'u-1', is_at_risk: true });
      streakService.processWeeklyStreakCheck.mockResolvedValue([user1]);
      streakService.filterUsersWithoutBookingThisWeek.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).not.toHaveBeenCalled();
    });

    it('does not call addBulk when no users are at risk', async () => {
      streakService.processWeeklyStreakCheck.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).not.toHaveBeenCalled();
    });

    it('does not call getAtRiskUsers on Monday', async () => {
      streakService.processWeeklyStreakCheck.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(streakService.getAtRiskUsers).not.toHaveBeenCalled();
    });

    it('is idempotent — second tick in the same day is a no-op', async () => {
      streakService.processWeeklyStreakCheck.mockResolvedValue([]);

      await service.handleStreakTick();
      await service.handleStreakTick();

      expect(streakService.processWeeklyStreakCheck).toHaveBeenCalledTimes(1);
    });

    it('does not mark Monday as processed when runMondayCheck fails', async () => {
      streakService.processWeeklyStreakCheck
        .mockRejectedValueOnce(new Error('transient failure'))
        .mockResolvedValue([]);

      await service.handleStreakTick();
      await service.handleStreakTick();

      expect(streakService.processWeeklyStreakCheck).toHaveBeenCalledTimes(2);
    });

    it('uses one tick snapshot for all studios in a run', async () => {
      prismaService.homeStudio.findMany.mockResolvedValue([
        UTC_STUDIO,
        { id: 'studio-3', timezone: 'UTC' },
      ] as any);
      streakService.processWeeklyStreakCheck.mockResolvedValue([]);
      const processStudioSpy = jest.spyOn(service as any, 'processStudio');

      await service.handleStreakTick();

      const firstTickArg = processStudioSpy.mock.calls[0][2];
      const secondTickArg = processStudioSpy.mock.calls[1][2];

      expect(processStudioSpy).toHaveBeenCalledTimes(2);
      expect(firstTickArg).toBe(secondTickArg);
      expect(firstTickArg).toBeInstanceOf(Date);
    });
  });

  describe('handleStreakTick — Thursday window (UTC studio)', () => {
    freezeTime(THURSDAY_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      notifyQueue = module.get(QUEUE_TOKEN);

      prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
      prismaService.$executeRaw.mockResolvedValue(1 as any);
      prismaService.homeStudio.findMany.mockResolvedValue([UTC_STUDIO] as any);
    });

    it('calls getAtRiskUsers for the studio', async () => {
      streakService.getAtRiskUsers.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(streakService.getAtRiskUsers).toHaveBeenCalledWith(UTC_STUDIO.id);
    });

    it('enqueues second-notify jobs for at-risk users', async () => {
      const user1 = buildUserStreak({ user_id: 'u-1', is_at_risk: true });
      const user2 = buildUserStreak({ user_id: 'u-2', is_at_risk: true });
      streakService.getAtRiskUsers.mockResolvedValue([user1, user2]);
      streakService.filterUsersWithoutBookingThisWeek.mockResolvedValue([user1, user2]);

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          name: 'second-notify',
          data: {
            userId: 'u-1',
            userStreakId: user1.id,
            studioId: UTC_STUDIO.id,
            timezone: UTC_STUDIO.timezone,
          },
        }),
        expect.objectContaining({
          name: 'second-notify',
          data: {
            userId: 'u-2',
            userStreakId: user2.id,
            studioId: UTC_STUDIO.id,
            timezone: UTC_STUDIO.timezone,
          },
        }),
      ]);
    });

    it('suppresses second-notify for users who have a booking this week', async () => {
      const user1 = buildUserStreak({ user_id: 'u-1', is_at_risk: true });
      const user2 = buildUserStreak({ user_id: 'u-2', is_at_risk: true });
      streakService.getAtRiskUsers.mockResolvedValue([user1, user2]);
      // u-1 has a booking — only u-2 gets through the filter
      streakService.filterUsersWithoutBookingThisWeek.mockResolvedValue([user2]);

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          name: 'second-notify',
          data: expect.objectContaining({ userId: 'u-2' }),
        }),
      ]);
    });

    it('does not call addBulk when no second-round users', async () => {
      streakService.getAtRiskUsers.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).not.toHaveBeenCalled();
    });

    it('does not enqueue when all at-risk users have a booking this week', async () => {
      const user1 = buildUserStreak({ user_id: 'u-1', is_at_risk: true });
      streakService.getAtRiskUsers.mockResolvedValue([user1]);
      streakService.filterUsersWithoutBookingThisWeek.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).not.toHaveBeenCalled();
    });

    it('does not run Monday check on Thursday', async () => {
      streakService.getAtRiskUsers.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(streakService.processWeeklyStreakCheck).not.toHaveBeenCalled();
    });

    it('is idempotent — second tick on the same Thursday is a no-op', async () => {
      streakService.getAtRiskUsers.mockResolvedValue([]);

      await service.handleStreakTick();
      await service.handleStreakTick();

      expect(streakService.getAtRiskUsers).toHaveBeenCalledTimes(1);
    });
  });

  describe('handleStreakTick — outside window', () => {
    freezeTime(OUTSIDE_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      notifyQueue = module.get(QUEUE_TOKEN);

      prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
      prismaService.$executeRaw.mockResolvedValue(1 as any);
      prismaService.homeStudio.findMany.mockResolvedValue([UTC_STUDIO] as any);
    });

    it('does not run any streak check when time is outside Monday/Thursday 08:00 local hour', async () => {
      await service.handleStreakTick();

      expect(streakService.processWeeklyStreakCheck).not.toHaveBeenCalled();
      expect(streakService.getAtRiskUsers).not.toHaveBeenCalled();
    });
  });

  describe('handleStreakTick — RUN_CRONS guard', () => {
    freezeTime(MONDAY_WINDOW);

    it('skips all processing when RUN_CRONS is false', async () => {
      const module = await Test.createTestingModule({
        providers: [
          StreakCronService,
          mockStreakService(),
          mockPrismaService(),
          mockConfigService({ get: jest.fn().mockReturnValue('false') }),
          {
            provide: QUEUE_TOKEN,
            useValue: { addBulk: jest.fn() },
          },
        ],
      }).compile();

      const svc = module.get(StreakCronService);
      const prisma = module.get(PrismaService) as DeepMockProxy<PrismaClient>;

      await svc.handleStreakTick();

      expect(prisma.homeStudio.findMany).not.toHaveBeenCalled();
    });
  });

  describe('handleStreakTick — advisory lock guard', () => {
    freezeTime(MONDAY_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      prismaService.homeStudio.findMany.mockResolvedValue([UTC_STUDIO] as any);
      prismaService.$executeRaw.mockResolvedValue(1 as any);
    });

    it('skips processing when advisory lock is not acquired', async () => {
      prismaService.$queryRaw.mockResolvedValue([{ acquired: false }] as any);

      await service.handleStreakTick();

      expect(prismaService.homeStudio.findMany).not.toHaveBeenCalled();
      expect(streakService.processWeeklyStreakCheck).not.toHaveBeenCalled();
      expect(prismaService.$executeRaw).not.toHaveBeenCalled();
    });

    it('releases advisory lock after successful run', async () => {
      prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
      streakService.processWeeklyStreakCheck.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(prismaService.$executeRaw).toHaveBeenCalledTimes(1);
      expect(prismaService.$executeRaw).toHaveBeenCalledWith(
        expect.arrayContaining([expect.stringContaining('pg_advisory_unlock')]),
        'streak-cron-tick-v1',
      );
    });

    it('releases advisory lock even when studio processing throws', async () => {
      prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
      prismaService.homeStudio.findMany.mockRejectedValueOnce(
        new Error('db error'),
      );

      await expect(service.handleStreakTick()).rejects.toThrow('db error');

      expect(prismaService.$executeRaw).toHaveBeenCalledTimes(1);
      expect(prismaService.$executeRaw).toHaveBeenCalledWith(
        expect.arrayContaining([expect.stringContaining('pg_advisory_unlock')]),
        'streak-cron-tick-v1',
      );
    });
  });

  describe('handleStreakTick — studio cache', () => {
    freezeTime(MONDAY_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      notifyQueue = module.get(QUEUE_TOKEN);

      prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
      prismaService.$executeRaw.mockResolvedValue(1 as any);
      prismaService.homeStudio.findMany.mockResolvedValue([UTC_STUDIO] as any);
      streakService.processWeeklyStreakCheck.mockResolvedValue([]);
    });

    it('reads the studio list from the DB on the first tick only within the TTL window', async () => {
      await service.handleStreakTick();
      await service.handleStreakTick();
      await service.handleStreakTick();

      expect(prismaService.homeStudio.findMany).toHaveBeenCalledTimes(1);
    });

    it('refreshes the studio list after the TTL elapses', async () => {
      await service.handleStreakTick();
      jest.advanceTimersByTime(60 * 60 * 1_000 + 1);
      await service.handleStreakTick();

      expect(prismaService.homeStudio.findMany).toHaveBeenCalledTimes(2);
    });

    it('does not poison the cache when findMany throws', async () => {
      prismaService.homeStudio.findMany
        .mockRejectedValueOnce(new Error('transient DB error'))
        .mockResolvedValue([UTC_STUDIO] as any);

      await expect(service.handleStreakTick()).rejects.toThrow(
        'transient DB error',
      );
      await service.handleStreakTick();

      expect(prismaService.homeStudio.findMany).toHaveBeenCalledTimes(2);
      expect(streakService.processWeeklyStreakCheck).toHaveBeenCalledTimes(1);
    });
  });

  describe('handleStreakTick — AEST studio time zone (UTC+10 / +11 DST)', () => {
    /**
     * 2030-01-07 is in Australian summer (DST active → UTC+11).
     * At UTC Mon 08:00, Sydney local is Mon 19:00 AEDT — outside the Mon 08:00
     * local hour window, so the AEST studio must not run.
     */
    freezeTime(MONDAY_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      notifyQueue = module.get(QUEUE_TOKEN);

      prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
      prismaService.$executeRaw.mockResolvedValue(1 as any);
      prismaService.homeStudio.findMany.mockResolvedValue([AEST_STUDIO] as any);
    });

    it('does NOT trigger Monday check for AEST studio when local hour is not 08:00', async () => {
      await service.handleStreakTick();

      expect(streakService.processWeeklyStreakCheck).not.toHaveBeenCalled();
    });
  });

  describe('handleStreakTick — US Eastern studio time zone (UTC-5 in winter)', () => {
    /**
     * 2030-01-07 is US winter (EST active → UTC-5).
     * At UTC Mon 08:00, NY local is Mon 03:00 EST — outside the Mon 08:00 local
     * hour, so the window must NOT fire.
     * At UTC Mon 13:00, NY local is Mon 08:00 EST — window MUST fire.
     * This exercises the negative-offset code path that AEST (positive) does not.
     */

    describe('when UTC tick is Monday 08:00 (early morning in NY, outside local 8th hour)', () => {
      freezeTime(MONDAY_WINDOW);

      beforeEach(async () => {
        const module = await buildModule()();
        service = module.get(StreakCronService);
        streakService = module.get(StreakService) as jest.Mocked<StreakService>;
        prismaService = module.get(
          PrismaService,
        ) as DeepMockProxy<PrismaClient>;

        prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
        prismaService.$executeRaw.mockResolvedValue(1 as any);
        prismaService.homeStudio.findMany.mockResolvedValue([NY_STUDIO] as any);
      });

      it('does NOT trigger Monday check for NY studio when local hour is not 08:00', async () => {
        await service.handleStreakTick();

        expect(streakService.processWeeklyStreakCheck).not.toHaveBeenCalled();
      });
    });

    describe('when UTC tick is Monday 13:00 (Monday 08:00 EST)', () => {
      freezeTime(NY_MONDAY_WINDOW);

      beforeEach(async () => {
        const module = await buildModule()();
        service = module.get(StreakCronService);
        streakService = module.get(StreakService) as jest.Mocked<StreakService>;
        prismaService = module.get(
          PrismaService,
        ) as DeepMockProxy<PrismaClient>;
        notifyQueue = module.get(QUEUE_TOKEN);

        prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
        prismaService.$executeRaw.mockResolvedValue(1 as any);
        prismaService.homeStudio.findMany.mockResolvedValue([NY_STUDIO] as any);
        streakService.processWeeklyStreakCheck.mockResolvedValue([]);
      });

      it('triggers Monday check for NY studio at its local 08:00 hour', async () => {
        await service.handleStreakTick();

        expect(streakService.processWeeklyStreakCheck).toHaveBeenCalledWith(
          NY_STUDIO.id,
        );
      });

      it('does not trigger Thursday check on NY Monday', async () => {
        await service.handleStreakTick();

        expect(streakService.getAtRiskUsers).not.toHaveBeenCalled();
      });
    });

    describe('when UTC tick is Thursday 13:00 (Thursday 08:00 EST)', () => {
      freezeTime(NY_THURSDAY_WINDOW);

      beforeEach(async () => {
        const module = await buildModule()();
        service = module.get(StreakCronService);
        streakService = module.get(StreakService) as jest.Mocked<StreakService>;
        prismaService = module.get(
          PrismaService,
        ) as DeepMockProxy<PrismaClient>;
        notifyQueue = module.get(QUEUE_TOKEN);

        prismaService.$queryRaw.mockResolvedValue([{ acquired: true }] as any);
        prismaService.$executeRaw.mockResolvedValue(1 as any);
        prismaService.homeStudio.findMany.mockResolvedValue([NY_STUDIO] as any);
        streakService.getAtRiskUsers.mockResolvedValue([]);
      });

      it('triggers Thursday check for NY studio at its local 08:00 hour', async () => {
        await service.handleStreakTick();

        expect(streakService.getAtRiskUsers).toHaveBeenCalledWith(NY_STUDIO.id);
      });

      it('does not trigger Monday check on NY Thursday', async () => {
        await service.handleStreakTick();

        expect(streakService.processWeeklyStreakCheck).not.toHaveBeenCalled();
      });
    });
  });
});

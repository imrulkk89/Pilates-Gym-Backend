import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { buildUserStreak } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import {
  mockConfigService,
  mockNotificationsService,
  mockPrismaService,
  mockStreakService,
} from 'test/utils/mock-providers';
import { StreakCronService } from './streak-cron.service';
import { StreakService } from './streak.service';

const QUEUE_TOKEN = getQueueToken('streak-notifications');

/** Monday 2030-01-07 00:05:00 UTC — triggers Monday window for UTC studios. */
const MONDAY_WINDOW = '2030-01-07T00:05:00.000Z';
/** Thursday 2030-01-10 00:05:00 UTC — triggers Thursday window for UTC studios. */
const THURSDAY_WINDOW = '2030-01-10T00:05:00.000Z';
/** Monday 2030-01-07 06:00:00 UTC — outside any window. */
const OUTSIDE_WINDOW = '2030-01-07T06:00:00.000Z';

const UTC_STUDIO = { id: 'studio-1', timezone: 'UTC' };
const AEST_STUDIO = { id: 'studio-2', timezone: 'Australia/Sydney' };

function buildModule() {
  return async (): Promise<TestingModule> => {
    return Test.createTestingModule({
      providers: [
        StreakCronService,
        mockStreakService(),
        mockNotificationsService(),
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
  let notificationsService: jest.Mocked<NotificationsService>;
  let prismaService: DeepMockProxy<PrismaClient>;
  let notifyQueue: { addBulk: jest.Mock };

  describe('handleStreakTick — Monday window (UTC studio)', () => {
    freezeTime(MONDAY_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      notificationsService = module.get(
        NotificationsService,
      ) as jest.Mocked<NotificationsService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      notifyQueue = module.get(QUEUE_TOKEN);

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

      await service.handleStreakTick();

      expect(notifyQueue.addBulk).toHaveBeenCalledWith([
        expect.objectContaining({
          name: 'first-notify',
          data: { userId: 'u-1' },
        }),
        expect.objectContaining({
          name: 'first-notify',
          data: { userId: 'u-2' },
        }),
      ]);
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
  });

  describe('handleStreakTick — Thursday window (UTC studio)', () => {
    freezeTime(THURSDAY_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      notificationsService = module.get(
        NotificationsService,
      ) as jest.Mocked<NotificationsService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      notifyQueue = module.get(QUEUE_TOKEN);

      prismaService.homeStudio.findMany.mockResolvedValue([UTC_STUDIO] as any);
    });

    it('calls getAtRiskUsers with second level for the studio', async () => {
      streakService.getAtRiskUsers.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(streakService.getAtRiskUsers).toHaveBeenCalledWith(
        'second',
        UTC_STUDIO.id,
      );
    });

    it('sends second-notify push and updates second_notified_at for each at-risk user', async () => {
      const user = buildUserStreak({ user_id: 'u-1', is_at_risk: true });
      streakService.getAtRiskUsers.mockResolvedValue([user]);
      notificationsService.create.mockResolvedValue(null as any);
      prismaService.userStreak.update.mockResolvedValue(user);

      await service.handleStreakTick();

      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'u-1',
          title: 'Your streak is about to end!',
        }),
      );
      expect(prismaService.userStreak.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: user.id },
          data: expect.objectContaining({
            second_notified_at: expect.any(Date),
          }),
        }),
      );
    });

    it('skips notification send when no second-round users', async () => {
      streakService.getAtRiskUsers.mockResolvedValue([]);

      await service.handleStreakTick();

      expect(notificationsService.create).not.toHaveBeenCalled();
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

      prismaService.homeStudio.findMany.mockResolvedValue([UTC_STUDIO] as any);
    });

    it('does not run any streak check when time is outside Monday/Thursday 00:05', async () => {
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
          mockNotificationsService(),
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

  describe('handleStreakTick — AEST studio time zone (UTC+10 / +11 DST)', () => {
    /**
     * 2030-01-07 is in Australian summer (DST active → UTC+11).
     * Local Monday 00:05 AEDT = 2030-01-06T13:05:00.000Z (Sunday UTC).
     * So this UTC Monday window should NOT trigger the AEST studio.
     */
    freezeTime(MONDAY_WINDOW);

    beforeEach(async () => {
      const module = await buildModule()();
      service = module.get(StreakCronService);
      streakService = module.get(StreakService) as jest.Mocked<StreakService>;
      prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
      notifyQueue = module.get(QUEUE_TOKEN);

      prismaService.homeStudio.findMany.mockResolvedValue([AEST_STUDIO] as any);
    });

    it('does NOT trigger Monday check for AEST studio when UTC is Monday 00:05', async () => {
      await service.handleStreakTick();

      expect(streakService.processWeeklyStreakCheck).not.toHaveBeenCalled();
    });
  });
});

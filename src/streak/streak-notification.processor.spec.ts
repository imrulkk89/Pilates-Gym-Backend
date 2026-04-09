import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { StreakNotificationProcessor } from './streak-notification.processor';
import {
  mockNotificationsService,
  mockPrismaService,
} from 'test/utils/mock-providers';
import { buildUserStreak } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';

const FROZEN_NOW = '2030-01-07T00:05:00.000Z';

function makeJob(data: { userId: string }) {
  return { name: 'first-notify', data } as any;
}

describe('StreakNotificationProcessor', () => {
  let processor: StreakNotificationProcessor;
  let notificationsService: jest.Mocked<NotificationsService>;
  let prismaService: DeepMockProxy<PrismaClient>;

  freezeTime(FROZEN_NOW);

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StreakNotificationProcessor,
        mockNotificationsService(),
        mockPrismaService(),
      ],
    }).compile();

    processor = module.get(StreakNotificationProcessor);
    notificationsService = module.get(
      NotificationsService,
    ) as jest.Mocked<NotificationsService>;
    prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
  });

  describe('process — first-notify', () => {
    it('sends notification and stamps first_notified_at when user is at risk', async () => {
      const streak = buildUserStreak({
        user_id: 'u-1',
        is_at_risk: true,
        first_notified_at: null,
      });
      prismaService.userStreak.findUnique.mockResolvedValue(streak);
      notificationsService.create.mockResolvedValue(null as any);
      prismaService.userStreak.update.mockResolvedValue(streak);

      await processor.process(makeJob({ userId: 'u-1' }));

      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'u-1',
          title: "Don't lose your streak!",
        }),
      );
      expect(prismaService.userStreak.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { user_id: 'u-1' },
          data: { first_notified_at: new Date(FROZEN_NOW) },
        }),
      );
    });

    it('skips sending when user is no longer at risk (attended after job was enqueued)', async () => {
      const streak = buildUserStreak({
        user_id: 'u-1',
        is_at_risk: false,
        first_notified_at: null,
      });
      prismaService.userStreak.findUnique.mockResolvedValue(streak);

      await processor.process(makeJob({ userId: 'u-1' }));

      expect(notificationsService.create).not.toHaveBeenCalled();
      expect(prismaService.userStreak.update).not.toHaveBeenCalled();
    });

    it('skips sending when first_notified_at is already set (duplicate job guard)', async () => {
      const streak = buildUserStreak({
        user_id: 'u-1',
        is_at_risk: true,
        first_notified_at: new Date('2030-01-07T00:05:00.000Z'),
      });
      prismaService.userStreak.findUnique.mockResolvedValue(streak);

      await processor.process(makeJob({ userId: 'u-1' }));

      expect(notificationsService.create).not.toHaveBeenCalled();
      expect(prismaService.userStreak.update).not.toHaveBeenCalled();
    });

    it('skips gracefully when no UserStreak row exists for the user', async () => {
      prismaService.userStreak.findUnique.mockResolvedValue(null);

      await processor.process(makeJob({ userId: 'u-unknown' }));

      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('ignores unrecognised job names', async () => {
      const job = { name: 'unknown-job', data: { userId: 'u-1' } } as any;

      await processor.process(job);

      expect(prismaService.userStreak.findUnique).not.toHaveBeenCalled();
      expect(notificationsService.create).not.toHaveBeenCalled();
    });
  });
});

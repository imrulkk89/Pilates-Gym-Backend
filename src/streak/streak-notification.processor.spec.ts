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
import { freezeTime } from 'test/utils/freeze-time';

const FROZEN_NOW = '2030-01-07T00:05:00.000Z';

function makeFirstNotifyJob(data: { userId: string }) {
  return { name: 'first-notify', data } as any;
}

function makeSecondNotifyJob(data: { userId: string; userStreakId: string }) {
  return { name: 'second-notify', data } as any;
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
    it('claims row then sends notification when user is at risk and not yet notified', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      notificationsService.create.mockResolvedValue(null as any);

      await processor.process(makeFirstNotifyJob({ userId: 'u-1' }));

      expect(prismaService.userStreak.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            user_id: 'u-1',
            is_at_risk: true,
            first_notified_at: null,
          },
          data: { first_notified_at: new Date(FROZEN_NOW) },
        }),
      );
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'u-1',
          title: "Don't lose your streak!",
        }),
      );
    });

    it('skips sending when user is no longer at risk (attended after job was enqueued)', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 0 });

      await processor.process(makeFirstNotifyJob({ userId: 'u-1' }));

      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('skips sending when first_notified_at is already set (duplicate job guard)', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 0 });

      await processor.process(makeFirstNotifyJob({ userId: 'u-1' }));

      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('skips gracefully when no UserStreak row exists for the user', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 0 });

      await processor.process(makeFirstNotifyJob({ userId: 'u-unknown' }));

      expect(notificationsService.create).not.toHaveBeenCalled();
    });
  });

  describe('process — second-notify', () => {
    it('claims row by userStreakId then sends notification when user is still at risk', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      notificationsService.create.mockResolvedValue(null as any);

      await processor.process(
        makeSecondNotifyJob({ userId: 'u-1', userStreakId: 'us-1' }),
      );

      expect(prismaService.userStreak.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'us-1',
            is_at_risk: true,
            second_notified_at: null,
          },
          data: { second_notified_at: new Date(FROZEN_NOW) },
        }),
      );
      expect(notificationsService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'u-1',
          title: 'Your streak is about to end!',
        }),
      );
    });

    it('skips sending when user is no longer at risk (attended between Monday and Thursday)', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 0 });

      await processor.process(
        makeSecondNotifyJob({ userId: 'u-1', userStreakId: 'us-1' }),
      );

      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('skips sending when second_notified_at is already set (duplicate job guard)', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 0 });

      await processor.process(
        makeSecondNotifyJob({ userId: 'u-1', userStreakId: 'us-1' }),
      );

      expect(notificationsService.create).not.toHaveBeenCalled();
    });
  });

  describe('process — unrecognised job', () => {
    it('throws for unrecognised job names', async () => {
      const job = { name: 'unknown-job', data: { userId: 'u-1' } } as any;

      await expect(processor.process(job)).rejects.toThrow(
        'Unknown job name on streak-notifications queue: unknown-job',
      );

      expect(prismaService.userStreak.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.create).not.toHaveBeenCalled();
    });
  });
});

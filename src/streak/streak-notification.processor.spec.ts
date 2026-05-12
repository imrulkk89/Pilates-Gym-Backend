import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { NotificationsService } from 'src/notifications/notifications.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { StreakService } from 'src/streak/streak.service';
import { freezeTime } from 'test/utils/freeze-time';
import {
  mockNotificationsService,
  mockPrismaService,
  mockStreakService,
} from 'test/utils/mock-providers';
import { StreakNotificationProcessor } from './streak-notification.processor';

const FROZEN_NOW = '2030-01-07T00:05:00.000Z';
const STUDIO_ID = 'studio-1';

function makeFirstNotifyJob(data: { userId: string; studioId?: string }) {
  return {
    name: 'first-notify',
    data: { studioId: STUDIO_ID, ...data },
  } as any;
}

function makeSecondNotifyJob(data: {
  userId: string;
  userStreakId: string;
  studioId?: string;
}) {
  return {
    name: 'second-notify',
    data: { studioId: STUDIO_ID, ...data },
  } as any;
}

describe('StreakNotificationProcessor', () => {
  let processor: StreakNotificationProcessor;
  let notificationsService: jest.Mocked<NotificationsService>;
  let prismaService: DeepMockProxy<PrismaClient>;
  let streakService: jest.Mocked<StreakService>;

  freezeTime(FROZEN_NOW);

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StreakNotificationProcessor,
        mockNotificationsService(),
        mockPrismaService(),
        mockStreakService(),
      ],
    }).compile();

    processor = module.get(StreakNotificationProcessor);
    notificationsService = module.get(
      NotificationsService,
    ) as jest.Mocked<NotificationsService>;
    prismaService = module.get(PrismaService) as DeepMockProxy<PrismaClient>;
    streakService = module.get(StreakService) as jest.Mocked<StreakService>;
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

    it('rolls back claim and rethrows when notification send fails', async () => {
      prismaService.userStreak.updateMany
        .mockResolvedValueOnce({ count: 1 }) // claim
        .mockResolvedValueOnce({ count: 1 }); // rollback
      notificationsService.create.mockRejectedValueOnce(
        new Error('push failed'),
      );

      await expect(
        processor.process(makeFirstNotifyJob({ userId: 'u-1' })),
      ).rejects.toThrow('push failed');

      expect(prismaService.userStreak.updateMany).toHaveBeenCalledTimes(2);
      expect(prismaService.userStreak.updateMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: { user_id: 'u-1', first_notified_at: new Date(FROZEN_NOW) },
          data: { first_notified_at: null },
        }),
      );
    });

    it('skips claim and send when user has a scheduled booking at the home studio this week', async () => {
      streakService.userHasScheduledBookingThisWeek.mockResolvedValue(true);

      await processor.process(makeFirstNotifyJob({ userId: 'u-1' }));

      expect(prismaService.userStreak.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('passes userId and studioId to the booking check', async () => {
      streakService.userHasScheduledBookingThisWeek.mockResolvedValue(false);
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      notificationsService.create.mockResolvedValue(null as any);

      await processor.process(makeFirstNotifyJob({ userId: 'u-1' }));

      expect(
        streakService.userHasScheduledBookingThisWeek,
      ).toHaveBeenCalledWith('u-1', STUDIO_ID);
    });

    it('skips booking check and continues when studioId is absent (legacy job payload)', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      notificationsService.create.mockResolvedValue(null as any);

      await processor.process(
        makeFirstNotifyJob({ userId: 'u-1', studioId: undefined as any }),
      );

      expect(
        streakService.userHasScheduledBookingThisWeek,
      ).not.toHaveBeenCalled();
      expect(notificationsService.create).toHaveBeenCalled();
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

    it('rolls back claim and rethrows when notification send fails', async () => {
      prismaService.userStreak.updateMany
        .mockResolvedValueOnce({ count: 1 }) // claim
        .mockResolvedValueOnce({ count: 1 }); // rollback
      notificationsService.create.mockRejectedValueOnce(
        new Error('push failed'),
      );

      await expect(
        processor.process(
          makeSecondNotifyJob({ userId: 'u-1', userStreakId: 'us-1' }),
        ),
      ).rejects.toThrow('push failed');

      expect(prismaService.userStreak.updateMany).toHaveBeenCalledTimes(2);
      expect(prismaService.userStreak.updateMany).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          where: { id: 'us-1', second_notified_at: new Date(FROZEN_NOW) },
          data: { second_notified_at: null },
        }),
      );
    });

    it('skips claim and send when user has a scheduled booking at the home studio this week', async () => {
      streakService.userHasScheduledBookingThisWeek.mockResolvedValue(true);

      await processor.process(
        makeSecondNotifyJob({ userId: 'u-1', userStreakId: 'us-1' }),
      );

      expect(prismaService.userStreak.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.create).not.toHaveBeenCalled();
    });

    it('passes userId and studioId to the booking check', async () => {
      streakService.userHasScheduledBookingThisWeek.mockResolvedValue(false);
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      notificationsService.create.mockResolvedValue(null as any);

      await processor.process(
        makeSecondNotifyJob({ userId: 'u-1', userStreakId: 'us-1' }),
      );

      expect(
        streakService.userHasScheduledBookingThisWeek,
      ).toHaveBeenCalledWith('u-1', STUDIO_ID);
    });

    it('skips booking check and continues when studioId is absent (legacy job payload)', async () => {
      prismaService.userStreak.updateMany.mockResolvedValue({ count: 1 });
      notificationsService.create.mockResolvedValue(null as any);

      await processor.process(
        makeSecondNotifyJob({
          userId: 'u-1',
          userStreakId: 'us-1',
          studioId: undefined as any,
        }),
      );

      expect(
        streakService.userHasScheduledBookingThisWeek,
      ).not.toHaveBeenCalled();
      expect(notificationsService.create).toHaveBeenCalled();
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

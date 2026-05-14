import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { ActivityType } from './types/activityTypes';
import { DeepMockProxy } from 'jest-mock-extended';
import { ORIENTATION_CLASS_TYPE_NAME } from 'src/common/constants';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { StreakService } from 'src/streak/streak.service';
import { buildStudio } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import {
  mockAnalyticsService,
  mockPrismaService,
  mockStreakService,
} from 'test/utils/mock-providers';
import { ActivityService } from './activity.service';
import {
  SEGMENT_ATTENDANCE_QUEUE,
  SEGMENT_ATTENDANCE_SYNC_JOB,
  getSegmentAttendanceSyncJobId,
} from './segment-attendance.constants';

describe('ActivityService', () => {
  let service: ActivityService;
  let prismaService: DeepMockProxy<PrismaClient>;
  let analyticsService: AnalyticsService;
  let streakService: Pick<StreakService, 'handleClassAttended'>;
  let segmentAttendanceQueue: {
    add: jest.Mock;
    getJob: jest.Mock;
  };

  beforeEach(async () => {
    const queueMock = {
      add: jest.fn().mockResolvedValue(undefined),
      getJob: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ActivityService,
        mockPrismaService(),
        mockAnalyticsService(),
        mockStreakService(),
        {
          provide: getQueueToken(SEGMENT_ATTENDANCE_QUEUE),
          useValue: queueMock,
        },
      ],
    }).compile();

    service = module.get(ActivityService);
    prismaService = module.get(PrismaService);
    analyticsService = module.get(AnalyticsService);
    streakService = module.get(StreakService);
    segmentAttendanceQueue = queueMock;
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('syncAttendanceSegmentTraits', () => {
    freezeTime('2030-01-15T12:00:00.000Z');

    it('enqueues a job with no excluded class types when omitted', async () => {
      await service.syncAttendanceSegmentTraits('user-1');

      expect(segmentAttendanceQueue.add).toHaveBeenCalledWith(
        SEGMENT_ATTENDANCE_SYNC_JOB,
        {
          userId: 'user-1',
          excludedClassTypes: [],
        },
        expect.objectContaining({
          jobId: getSegmentAttendanceSyncJobId('user-1', []),
          removeOnComplete: true,
          removeOnFail: true,
          attempts: 3,
        }),
      );
    });

    it('enqueues a job with custom excluded class types', async () => {
      await service.syncAttendanceSegmentTraits('user-1', ['CustomType']);

      expect(segmentAttendanceQueue.add).toHaveBeenCalledWith(
        SEGMENT_ATTENDANCE_SYNC_JOB,
        {
          userId: 'user-1',
          excludedClassTypes: ['CustomType'],
        },
        expect.objectContaining({
          jobId: getSegmentAttendanceSyncJobId('user-1', ['CustomType']),
        }),
      );
    });

    it('does not enqueue when a job for the same exclusion profile is already waiting', async () => {
      segmentAttendanceQueue.getJob.mockResolvedValue({
        getState: jest.fn().mockResolvedValue('waiting'),
        remove: jest.fn(),
      });

      await service.syncAttendanceSegmentTraits('user-1');

      expect(segmentAttendanceQueue.getJob).toHaveBeenCalledWith(
        getSegmentAttendanceSyncJobId('user-1', []),
      );
      expect(segmentAttendanceQueue.add).not.toHaveBeenCalled();
    });

    it('enqueues when a job exists only for a different exclusion profile', async () => {
      const jobIdEmpty = getSegmentAttendanceSyncJobId('user-1', []);
      segmentAttendanceQueue.getJob.mockImplementation((id: string) => {
        if (id === jobIdEmpty) {
          return Promise.resolve({
            getState: jest.fn().mockResolvedValue('waiting'),
            remove: jest.fn(),
          });
        }
        return Promise.resolve(null);
      });

      await service.syncAttendanceSegmentTraits('user-1', ['OtherType']);

      expect(segmentAttendanceQueue.add).toHaveBeenCalledWith(
        SEGMENT_ATTENDANCE_SYNC_JOB,
        {
          userId: 'user-1',
          excludedClassTypes: ['OtherType'],
        },
        expect.objectContaining({
          jobId: getSegmentAttendanceSyncJobId('user-1', ['OtherType']),
        }),
      );
    });
  });

  describe('handleClassAttendanceSideEffects', () => {
    it('enqueues attendance sync and updates the streak when studio timezone exists', async () => {
      await service.handleClassAttendanceSideEffects(
        'user-1',
        { id: 'studio-1', timezone: 'Australia/Sydney' },
        'DoorAccess',
      );

      expect(segmentAttendanceQueue.add).toHaveBeenCalledWith(
        SEGMENT_ATTENDANCE_SYNC_JOB,
        {
          userId: 'user-1',
          excludedClassTypes: [],
        },
        expect.objectContaining({
          jobId: getSegmentAttendanceSyncJobId('user-1', []),
        }),
      );
      expect(streakService.handleClassAttended).toHaveBeenCalledWith(
        'user-1',
        'Australia/Sydney',
      );
    });

    it('still enqueues attendance sync when studio timezone is missing', async () => {
      await service.handleClassAttendanceSideEffects(
        'user-1',
        { id: 'studio-1', timezone: null },
        'Kisi Webhook',
      );

      expect(segmentAttendanceQueue.add).toHaveBeenCalledWith(
        SEGMENT_ATTENDANCE_SYNC_JOB,
        {
          userId: 'user-1',
          excludedClassTypes: [],
        },
        expect.objectContaining({
          jobId: getSegmentAttendanceSyncJobId('user-1', []),
        }),
      );
      expect(streakService.handleClassAttended).not.toHaveBeenCalled();
    });

    it('skips streak when bookingId already has a BOOKING_ATTENDED activity (duplicate webhook)', async () => {
      prismaService.activity.findFirst.mockResolvedValue({
        id: 'activity-already-attended',
      } as any);

      await service.handleClassAttendanceSideEffects(
        'user-1',
        { id: 'studio-1', timezone: 'Australia/Sydney' },
        'Kisi Webhook',
        'booking-1',
      );

      expect(prismaService.activity.findFirst).toHaveBeenCalledWith({
        where: {
          booking_id: 'booking-1',
          type: ActivityType.BOOKING_ATTENDED,
        },
        select: { id: true },
      });
      expect(streakService.handleClassAttended).not.toHaveBeenCalled();
    });

    it('runs streak when bookingId has no BOOKING_ATTENDED activity yet (first delivery)', async () => {
      prismaService.activity.findFirst.mockResolvedValue(null);

      await service.handleClassAttendanceSideEffects(
        'user-1',
        { id: 'studio-1', timezone: 'Australia/Sydney' },
        'Kisi Webhook',
        'booking-1',
      );

      expect(prismaService.activity.findFirst).toHaveBeenCalledWith({
        where: {
          booking_id: 'booking-1',
          type: ActivityType.BOOKING_ATTENDED,
        },
        select: { id: true },
      });
      expect(streakService.handleClassAttended).toHaveBeenCalledWith(
        'user-1',
        'Australia/Sydney',
      );
    });

    it('skips idempotency check and runs streak when no bookingId is provided', async () => {
      await service.handleClassAttendanceSideEffects(
        'user-1',
        { id: 'studio-1', timezone: 'Australia/Sydney' },
        'DoorAccess',
      );

      expect(prismaService.activity.findFirst).not.toHaveBeenCalled();
      expect(streakService.handleClassAttended).toHaveBeenCalledWith(
        'user-1',
        'Australia/Sydney',
      );
    });
  });

  describe('executeSyncAttendanceSegmentTraits', () => {
    freezeTime('2030-01-15T12:00:00.000Z');

    const defaultExcluded = [ORIENTATION_CLASS_TYPE_NAME];

    it('returns without calling identify when user has no subscription', async () => {
      prismaService.subscription.findUnique.mockResolvedValue(null);

      await service.executeSyncAttendanceSegmentTraits(
        'user-1',
        defaultExcluded,
      );

      expect(analyticsService.identify).not.toHaveBeenCalled();
    });

    it('returns without calling identify when subscription has no studio', async () => {
      prismaService.subscription.findUnique.mockResolvedValue({
        studio: null,
      } as any);

      await service.executeSyncAttendanceSegmentTraits(
        'user-1',
        defaultExcluded,
      );

      expect(analyticsService.identify).not.toHaveBeenCalled();
    });

    it('identifies user with attended class counts when subscription exists', async () => {
      prismaService.subscription.findUnique.mockResolvedValue({
        studio: buildStudio({ id: 'studio-1', timezone: 'Australia/Sydney' }),
      } as any);
      (prismaService.$queryRaw as jest.Mock).mockImplementation(
        async (query: { strings?: string[] }) => {
          const joined = query?.strings?.join?.('') ?? '';
          if (joined.includes('BK.date >=')) {
            return [{ count: 2 }];
          }
          return [{ count: 7 }];
        },
      );

      await service.executeSyncAttendanceSegmentTraits('user-1');

      expect(analyticsService.identify).toHaveBeenCalledWith(
        'user-1',
        {
          total_attended_classes: 7,
          attended_classes_this_month: 2,
        },
        { rethrow: true },
      );
    });

    it('rethrows after Sentry so the BullMQ worker can retry', async () => {
      prismaService.subscription.findUnique.mockRejectedValue(
        new Error('db unavailable'),
      );

      await expect(
        service.executeSyncAttendanceSegmentTraits('user-1', defaultExcluded),
      ).rejects.toThrow('db unavailable');
    });

    it('rethrows when Segment identify fails so the worker can retry', async () => {
      prismaService.subscription.findUnique.mockResolvedValue({
        studio: buildStudio({ id: 'studio-1', timezone: 'Australia/Sydney' }),
      } as any);
      (prismaService.$queryRaw as jest.Mock).mockResolvedValue([{ count: 1 }]);
      (analyticsService.identify as jest.Mock).mockRejectedValueOnce(
        new Error('segment identify failed'),
      );

      await expect(
        service.executeSyncAttendanceSegmentTraits('user-1', defaultExcluded),
      ).rejects.toThrow('segment identify failed');
    });
  });
});

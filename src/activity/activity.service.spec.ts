import { getQueueToken } from '@nestjs/bullmq';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { ORIENTATION_CLASS_TYPE_NAME } from 'src/common/constants';
import { PrismaService } from 'src/prisma/prisma.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { buildStudio } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import {
  mockAnalyticsService,
  mockPrismaService,
} from 'test/utils/mock-providers';
import { ActivityService } from './activity.service';
import {
  SEGMENT_ATTENDANCE_QUEUE,
  SEGMENT_ATTENDANCE_SYNC_JOB,
  segmentAttendanceSyncJobId,
} from './segment-attendance.constants';

describe('ActivityService', () => {
  let service: ActivityService;
  let prismaService: DeepMockProxy<PrismaClient>;
  let analyticsService: AnalyticsService;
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
        {
          provide: getQueueToken(SEGMENT_ATTENDANCE_QUEUE),
          useValue: queueMock,
        },
      ],
    }).compile();

    service = module.get(ActivityService);
    prismaService = module.get(PrismaService);
    analyticsService = module.get(AnalyticsService);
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
          jobId: segmentAttendanceSyncJobId('user-1', []),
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
          jobId: segmentAttendanceSyncJobId('user-1', ['CustomType']),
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
        segmentAttendanceSyncJobId('user-1', []),
      );
      expect(segmentAttendanceQueue.add).not.toHaveBeenCalled();
    });

    it('enqueues when a job exists only for a different exclusion profile', async () => {
      const jobIdEmpty = segmentAttendanceSyncJobId('user-1', []);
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
          jobId: segmentAttendanceSyncJobId('user-1', ['OtherType']),
        }),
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

      expect(analyticsService.identify).toHaveBeenCalledWith('user-1', {
        total_attended_classes: 7,
        attended_classes_this_month: 2,
      });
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

  describe('executeSyncAttendanceSegmentTraitsStrict', () => {
    freezeTime('2030-01-15T12:00:00.000Z');

    it('rethrows when identify fails', async () => {
      prismaService.subscription.findUnique.mockResolvedValue({
        studio: buildStudio({ id: 'studio-1', timezone: 'Australia/Sydney' }),
      } as any);
      (prismaService.$queryRaw as jest.Mock).mockResolvedValue([{ count: 1 }]);
      (analyticsService.identify as jest.Mock).mockRejectedValueOnce(
        new Error('segment down'),
      );

      await expect(
        service.executeSyncAttendanceSegmentTraitsStrict('user-1', []),
      ).rejects.toThrow('segment down');
    });

    it('rethrows identify failures (both paths now propagate errors)', async () => {
      prismaService.subscription.findUnique.mockResolvedValue({
        studio: buildStudio({ id: 'studio-1', timezone: 'Australia/Sydney' }),
      } as any);
      (prismaService.$queryRaw as jest.Mock).mockResolvedValue([{ count: 1 }]);
      (analyticsService.identify as jest.Mock).mockRejectedValueOnce(
        new Error('segment down'),
      );

      await expect(
        service.executeSyncAttendanceSegmentTraits('user-1', []),
      ).rejects.toThrow('segment down');
    });
  });
});

import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { PrismaClient, ScheduledJobType } from '@prisma/client';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { SchedulerService } from './scheduler.service';
import { TaskService } from './task.service';
import { BookingWithClass } from './types/booking-with-class.type';
import { buildBooking, buildClassInstance } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';

describe('SchedulerService', () => {
  let service: SchedulerService;
  let prisma: DeepMockProxy<PrismaClient>;
  let schedulerRegistry: { addCronJob: jest.Mock; deleteCronJob: jest.Mock; doesExist: jest.Mock };
  let cronQueue: { add: jest.Mock };

  freezeTime();

  beforeEach(() => {
    prisma = mockDeep<PrismaClient>();
    schedulerRegistry = {
      addCronJob: jest.fn(),
      deleteCronJob: jest.fn(),
      doesExist: jest.fn().mockReturnValue(false),
    };
    cronQueue = { add: jest.fn().mockResolvedValue(undefined) };

    const taskService = {
      renewYearlySubsCredit: jest.fn(),
      sendPostClassCelebration: jest.fn(),
      checkNoShowFee: jest.fn(),
    } as unknown as TaskService;

    const configService = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'CLASS_CELEBRATION_NOTIFICATION_DELAY') return '60';
        return 'production';
      }),
    } as unknown as ConfigService;

    // Direct instantiation: SchedulerService's only DI-token dep is the
    // `crons` BullMQ queue (via @InjectQueue), and pulling TaskService through
    // NestJS DI triggers a circular metadata evaluation issue, so we bypass
    // the testing module here.
    service = new SchedulerService(
      prisma as any,
      taskService,
      schedulerRegistry as any,
      configService,
      cronQueue as any,
    );

    // Make scheduleJob take its early-return-and-delete branch by returning an
    // execute_at in the past from the mocked upsert. Idempotency assertions
    // care about the upsert call shape, not the downstream cron registration.
    prisma.scheduledJob.delete.mockResolvedValue({} as any);
  });

  describe('createOrUpdateSchedule', () => {
    it('omits id from the upsert create payload when no schedule_id is provided', async () => {
      prisma.scheduledJob.upsert.mockResolvedValue({
        id: 'generated-uuid',
        execute_at: new Date('2020-01-01T00:00:00.000Z'),
        job_type: ScheduledJobType.DEFAULT,
        meta_data: {},
        is_active: false,
        created_at: new Date('2020-01-01T00:00:00.000Z'),
      } as any);

      await service.createOrUpdateSchedule(
        new Date('2030-06-01T00:00:00.000Z'),
        ScheduledJobType.DEFAULT,
        false,
        { foo: 'bar' },
      );

      expect(prisma.scheduledJob.upsert).toHaveBeenCalledTimes(1);
      const upsertArgs = prisma.scheduledJob.upsert.mock.calls[0][0];
      expect(upsertArgs.where).toEqual({ id: '' });
      expect(upsertArgs.create).not.toHaveProperty('id');
      expect(upsertArgs.create).toMatchObject({
        execute_at: new Date('2030-06-01T00:00:00.000Z'),
        job_type: ScheduledJobType.DEFAULT,
        meta_data: { foo: 'bar' },
        is_active: false,
      });
    });

    it('persists the schedule_id as the row id when one is provided', async () => {
      const scheduleId = 'POST_CLASS_CELEBRATION-booking-1';
      prisma.scheduledJob.upsert.mockResolvedValue({
        id: scheduleId,
        execute_at: new Date('2020-01-01T00:00:00.000Z'),
        job_type: ScheduledJobType.POST_CLASS_CELEBRATION,
        meta_data: {},
        is_active: true,
        created_at: new Date('2020-01-01T00:00:00.000Z'),
      } as any);

      await service.createOrUpdateSchedule(
        new Date('2030-06-01T00:00:00.000Z'),
        ScheduledJobType.POST_CLASS_CELEBRATION,
        true,
        { booking_id: 'booking-1' },
        scheduleId,
      );

      expect(prisma.scheduledJob.upsert).toHaveBeenCalledTimes(1);
      const upsertArgs = prisma.scheduledJob.upsert.mock.calls[0][0];
      expect(upsertArgs.where).toEqual({ id: scheduleId });
      expect(upsertArgs.create).toMatchObject({
        id: scheduleId,
        execute_at: new Date('2030-06-01T00:00:00.000Z'),
        job_type: ScheduledJobType.POST_CLASS_CELEBRATION,
        meta_data: { booking_id: 'booking-1' },
        is_active: true,
      });
    });
  });

  describe('schedulePostClassCelebration', () => {
    const buildBookingWithClass = (
      overrides: Partial<BookingWithClass> = {},
    ): BookingWithClass =>
      ({
        ...buildBooking({ id: 'booking-1', studio_id: 'studio-1' }),
        class: buildClassInstance({
          id: 'class-instance-1',
          end_date: new Date('2030-01-10T23:45:00.000Z'),
        }),
        ...overrides,
      }) as BookingWithClass;

    beforeEach(() => {
      prisma.scheduledJob.upsert.mockResolvedValue({
        id: 'POST_CLASS_CELEBRATION-booking-1',
        execute_at: new Date('2020-01-01T00:00:00.000Z'),
        job_type: ScheduledJobType.POST_CLASS_CELEBRATION,
        meta_data: {},
        is_active: true,
        created_at: new Date('2020-01-01T00:00:00.000Z'),
      } as any);
    });

    it('upserts a celebration job 60 minutes after class end with a deterministic id', async () => {
      await service.schedulePostClassCelebration({
        userId: 'user-1',
        booking: buildBookingWithClass(),
      });

      expect(prisma.scheduledJob.upsert).toHaveBeenCalledTimes(1);
      const upsertArgs = prisma.scheduledJob.upsert.mock.calls[0][0];

      const expectedId = `${ScheduledJobType.POST_CLASS_CELEBRATION}-booking-1`;
      expect(upsertArgs.where).toEqual({ id: expectedId });
      expect(upsertArgs.create).toMatchObject({
        id: expectedId,
        job_type: ScheduledJobType.POST_CLASS_CELEBRATION,
        execute_at: new Date('2030-01-11T00:45:00.000Z'),
        is_active: true,
        meta_data: expect.objectContaining({
          user_id: 'user-1',
          booking_id: 'booking-1',
          studio_id: 'studio-1',
          class_end_date: new Date('2030-01-10T23:45:00.000Z'),
        }),
      });
    });

    it('reuses the same schedule id on repeated calls for the same booking so duplicate events do not insert new rows', async () => {
      const params = {
        userId: 'user-1',
        booking: buildBookingWithClass(),
      };

      await service.schedulePostClassCelebration(params);
      await service.schedulePostClassCelebration(params);

      const expectedId = `${ScheduledJobType.POST_CLASS_CELEBRATION}-booking-1`;
      expect(prisma.scheduledJob.upsert).toHaveBeenCalledTimes(2);
      for (const [args] of prisma.scheduledJob.upsert.mock.calls) {
        expect(args.where).toEqual({ id: expectedId });
        expect((args.create as any).id).toBe(expectedId);
      }
    });

    it('uses a different schedule id for a different booking so unrelated check-ins do not collide', async () => {
      await service.schedulePostClassCelebration({
        userId: 'user-1',
        booking: buildBookingWithClass({ id: 'booking-1' } as any),
      });
      await service.schedulePostClassCelebration({
        userId: 'user-1',
        booking: buildBookingWithClass({ id: 'booking-2' } as any),
      });

      const [firstCall, secondCall] = prisma.scheduledJob.upsert.mock.calls;
      expect(firstCall[0].where).toEqual({
        id: `${ScheduledJobType.POST_CLASS_CELEBRATION}-booking-1`,
      });
      expect(secondCall[0].where).toEqual({
        id: `${ScheduledJobType.POST_CLASS_CELEBRATION}-booking-2`,
      });
    });

    it('uses CLASS_CELEBRATION_NOTIFICATION_DELAY minutes as the offset when configured', async () => {
      const delayConfigService = {
        get: jest.fn().mockImplementation((key: string) => {
          if (key === 'CLASS_CELEBRATION_NOTIFICATION_DELAY') return '30';
          return 'production';
        }),
      } as unknown as ConfigService;

      const delayService = new SchedulerService(
        prisma as any,
        { renewYearlySubsCredit: jest.fn(), sendPostClassCelebration: jest.fn(), checkNoShowFee: jest.fn() } as unknown as TaskService,
        schedulerRegistry as any,
        delayConfigService,
        cronQueue as any,
      );

      await delayService.schedulePostClassCelebration({
        userId: 'user-1',
        booking: buildBookingWithClass(),
      });

      const upsertArgs = prisma.scheduledJob.upsert.mock.calls[0][0];
      // class ends at 2030-01-10T23:45:00Z; +30 min → 2030-01-11T00:15:00Z
      expect((upsertArgs.create as any).execute_at).toEqual(
        new Date('2030-01-11T00:15:00.000Z'),
      );
    });

    it('returns without scheduling when the class has no end_date', async () => {
      await service.schedulePostClassCelebration({
        userId: 'user-1',
        booking: buildBookingWithClass({
          class: { ...buildClassInstance(), end_date: null },
        } as any),
      });

      expect(prisma.scheduledJob.upsert).not.toHaveBeenCalled();
    });

    it('swallows scheduler errors so callers can fire-and-forget without unhandled rejections', async () => {
      prisma.scheduledJob.upsert.mockRejectedValueOnce(new Error('db down'));

      await expect(
        service.schedulePostClassCelebration({
          userId: 'user-1',
          booking: buildBookingWithClass(),
        }),
      ).resolves.toBeUndefined();
    });
  });
});

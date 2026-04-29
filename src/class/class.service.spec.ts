import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { addDays, format } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { buildSubscription } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import {
  mockPrismaService,
  mockSubscriptionRepository,
} from 'test/utils/mock-providers';
import { PrismaService } from 'src/prisma/prisma.service';
import { ClassEntry, ClassService } from './class.service';
import type { ClassInstanceData, ClassTemplateRow } from './types';

describe('ClassService', () => {
  let service: ClassService;
  let subscriptionRepository: jest.Mocked<SubscriptionRepositoryInterface>;
  let prismaService: DeepMockProxy<PrismaClient>;

  freezeTime();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ClassService,
        mockPrismaService(),
        mockSubscriptionRepository(),
      ],
    }).compile();

    service = module.get(ClassService);
    subscriptionRepository = module.get(SUBSCRIPTION_REPOSITORY_INTERFACE);
    prismaService = module.get(PrismaService);
  });

  describe('enrichWithAvailability', () => {
    const buildClassEntry = (overrides: Partial<ClassEntry> = {}): ClassEntry => ({
      class_id: 'class-template-1',
      class_instance_id: 'class-instance-1',
      start_date: new Date('2030-01-10T23:00:00.000Z'),
      end_date: new Date('2030-01-10T23:45:00.000Z'),
      start_time: '10:00',
      end_time: '10:45',
      class_size: 12,
      booked_slots: 4,
      waitlist_seats: 3,
      is_wait_list_enabled: true,
      is_class_full: false,
      is_waitlist_full: false,
      instance: true,
      schedule_id: 'schedule-1',
      week_day: 'MONDAY',
      is_peak_class: false,
      class_type_id: 'ct-1',
      name: 'Reformer',
      description: 'A reformer class',
      image_url: null,
      class_level: 'Beginner',
      ...overrides,
    });

    const setupDefaults = () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({ status: SubscriptionStatus.ACTIVE }),
      );
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);
    };

    it('should return a bookable class when all checks pass', async () => {
      setupDefaults();

      const result = await service.enrichWithAvailability(
        [buildClassEntry()],
        'user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].bookable).toBe(true);
      expect(result[0].unbookable_reason).toBeNull();
      expect(result[0].is_already_booked).toBe(false);
    });

    it('should exclude past classes from results', async () => {
      setupDefaults();

      const result = await service.enrichWithAvailability(
        [buildClassEntry({ start_date: new Date('2029-12-31T00:00:00.000Z') })],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should exclude classes during subscription pause from results', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({
          status: SubscriptionStatus.PAUSED,
          pause_date: new Date('2030-01-01T00:00:00.000Z'),
          resume_date: new Date('2030-02-01T00:00:00.000Z'),
        }),
      );
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry({ start_date: new Date('2030-01-15T00:00:00.000Z') })],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should exclude classes when subscription is canceled', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({ status: SubscriptionStatus.CANCELED }),
      );
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry()],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should exclude classes when non-renewing and class is after end date', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({
          status: SubscriptionStatus.NON_RENEWING,
          end_date: new Date('2030-01-05T00:00:00.000Z'),
        }),
      );
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry({ start_date: new Date('2030-01-10T23:00:00.000Z') })],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should return a bookable class for non-renewing when class is before end date', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({
          status: SubscriptionStatus.NON_RENEWING,
          end_date: new Date('2030-02-01T00:00:00.000Z'),
        }),
      );
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry({ start_date: new Date('2030-01-10T23:00:00.000Z') })],
        'user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].bookable).toBe(true);
      expect(result[0].unbookable_reason).toBeNull();
    });

    it('should exclude classes when subscription has pending changes', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue({
        ...buildSubscription({ status: SubscriptionStatus.ACTIVE }),
        scheduled_changes: [{ id: 'change-1' }],
      });
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry()],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should exclude classes when user has outstanding payments', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({ status: SubscriptionStatus.ACTIVE }),
      );
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(1);

      const result = await service.enrichWithAvailability(
        [buildClassEntry()],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should keep already-booked classes in results even when unbookable', async () => {
      setupDefaults();
      (prismaService.booking.findMany as jest.Mock).mockResolvedValue([
        { class_id: 'class-instance-1' },
      ]);

      const result = await service.enrichWithAvailability(
        [buildClassEntry({ class_instance_id: 'class-instance-1' })],
        'user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].bookable).toBe(false);
      expect(result[0].unbookable_reason).toBe('already_booked');
      expect(result[0].is_already_booked).toBe(true);
    });

    it('should exclude classes when class and waitlist are full', async () => {
      setupDefaults();

      const result = await service.enrichWithAvailability(
        [
          buildClassEntry({
            is_class_full: true,
            is_waitlist_full: true,
          }),
        ],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should return a bookable class when class is full but waitlist has space', async () => {
      setupDefaults();

      const result = await service.enrichWithAvailability(
        [
          buildClassEntry({
            is_class_full: true,
            is_waitlist_full: false,
            is_wait_list_enabled: true,
          }),
        ],
        'user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].bookable).toBe(true);
      expect(result[0].unbookable_reason).toBeNull();
    });

    it('should exclude classes when class is full and waitlist is disabled', async () => {
      setupDefaults();

      const result = await service.enrichWithAvailability(
        [
          buildClassEntry({
            is_class_full: true,
            is_wait_list_enabled: false,
            is_waitlist_full: false,
          }),
        ],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should not flag is_already_booked for template-only classes without an instance', async () => {
      setupDefaults();
      (prismaService.booking.findMany as jest.Mock).mockResolvedValue([
        { class_id: 'some-other-instance' },
      ]);

      const result = await service.enrichWithAvailability(
        [buildClassEntry({ class_instance_id: null })],
        'user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].is_already_booked).toBe(false);
    });

    it('should scope booking query to candidate class instance IDs', async () => {
      setupDefaults();

      await service.enrichWithAvailability(
        [buildClassEntry()],
        'user-1',
      );

      expect(
        subscriptionRepository.getSubscriptionByUserId,
      ).toHaveBeenCalledWith('user-1');
      expect(prismaService.booking.findMany).toHaveBeenCalledWith({
        where: {
          user_id: 'user-1',
          deleted_at: null,
          class_id: { in: ['class-instance-1'] },
        },
        select: { class_id: true },
      });
      expect(prismaService.invoice.count).toHaveBeenCalledWith({
        where: {
          user_id: 'user-1',
          status: 'payment_due',
          subscription_id: { not: null },
        },
      });
    });

    it('should return an empty array when subscription is null', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(null);
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry()],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should exclude classes when SCHEDULED_CANCEL and class is after end date', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({
          status: SubscriptionStatus.SCHEDULED_CANCEL,
          end_date: new Date('2030-01-05T00:00:00.000Z'),
        }),
      );
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry({ start_date: new Date('2030-01-10T23:00:00.000Z') })],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('should treat NON_RENEWING with null end_date as bookable', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({
          status: SubscriptionStatus.NON_RENEWING,
          end_date: null,
        }),
      );
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry()],
        'user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].bookable).toBe(true);
      expect(result[0].unbookable_reason).toBeNull();
    });

    it('should skip booking query when there are no candidate class instance IDs', async () => {
      setupDefaults();

      await service.enrichWithAvailability(
        [buildClassEntry({ class_instance_id: null })],
        'user-1',
      );

      expect(prismaService.booking.findMany).not.toHaveBeenCalled();
    });

    it('should filter mixed list to only bookable and already-booked classes', async () => {
      setupDefaults();
      (prismaService.booking.findMany as jest.Mock).mockResolvedValue([
        { class_id: 'booked-instance' },
      ]);

      const result = await service.enrichWithAvailability(
        [
          buildClassEntry({ class_instance_id: 'bookable-instance' }),
          buildClassEntry({
            class_instance_id: 'booked-instance',
            class_id: 'template-2',
          }),
          buildClassEntry({
            class_instance_id: 'full-instance',
            class_id: 'template-3',
            is_class_full: true,
            is_waitlist_full: true,
          }),
        ],
        'user-1',
      );

      expect(result).toHaveLength(2);
      expect(result[0].class_instance_id).toBe('bookable-instance');
      expect(result[0].bookable).toBe(true);
      expect(result[1].class_instance_id).toBe('booked-instance');
      expect(result[1].is_already_booked).toBe(true);
    });
  });

  describe('overlayClassInstances', () => {
    const invokeOverlay = (
      templates: ClassTemplateRow[],
      instances: ClassInstanceData[],
      timezone: string,
    ) =>
      (
        service as unknown as {
          overlayClassInstances: (
            t: ClassTemplateRow[],
            i: ClassInstanceData[],
            tz: string,
          ) => ClassEntry[];
        }
      ).overlayClassInstances(templates, instances, timezone);

    const buildTemplateRow = (
      overrides: Partial<ClassTemplateRow> = {},
    ): ClassTemplateRow => ({
      class_size: 10,
      waitlist_seats: 2,
      is_wait_list_enabled: true,
      booked_slots: 0,
      class_id: 'tmpl-1',
      schedule_id: 'sch-1',
      week_day: 'WEDNESDAY',
      start_time: '10:00',
      end_time: '10:45',
      is_peak_class: false,
      class_type_id: 'ct-1',
      name: 'Reformer',
      description: 'd',
      image_url: null,
      class_level: 'Beginner',
      start_date: new Date('2030-01-22T12:00:00.000Z'),
      end_date: new Date('2030-01-22T12:45:00.000Z'),
      ...overrides,
    });

    const buildInstance = (
      overrides: Partial<ClassInstanceData> = {},
    ): ClassInstanceData => ({
      class_id: 'inst-1',
      start_time: '10:00',
      end_time: '10:45',
      start_date: new Date('2030-01-22T12:00:00.000Z'),
      end_date: new Date('2030-01-22T12:45:00.000Z'),
      class_size: 10,
      is_deleted: false,
      class_template_id: 'tmpl-1',
      class_type_id: 'ct-1',
      name: 'Reformer',
      description: 'd',
      image_url: null,
      booked_slots: 3,
      ...overrides,
    });

    it('should prefer a non-deleted instance when multiple rows share template and date', () => {
      const template = buildTemplateRow();
      const instances = [
        buildInstance({
          class_id: 'inst-deleted',
          is_deleted: true,
          booked_slots: 10,
        }),
        buildInstance({
          class_id: 'inst-live',
          is_deleted: false,
          booked_slots: 4,
        }),
      ];

      const result = invokeOverlay([template], instances, 'UTC');

      expect(result).toHaveLength(1);
      expect(result[0].class_instance_id).toBe('inst-live');
      expect(result[0].booked_slots).toBe(4);
    });

    it('should drop the slot when only deleted instances exist for template and date', () => {
      const template = buildTemplateRow();
      const instances = [
        buildInstance({ class_id: 'inst-deleted', is_deleted: true }),
      ];

      const result = invokeOverlay([template], instances, 'UTC');

      expect(result).toHaveLength(0);
    });
  });

  describe('getUpcomingSlots', () => {
    it('should pass studio-local day bounds to getClassInstances', async () => {
      const timezone = 'America/New_York';
      const anchorDate = new Date('2030-01-15T12:00:00.000Z');

      prismaService.booking.findUnique.mockResolvedValue({
        class: {
          id: 'class-1',
          start_time: '10:00',
          end_time: '10:45',
          start_date: anchorDate,
          end_date: anchorDate,
          class_size: 10,
          is_deleted: false,
          class_template_id: 'tmpl-1',
          class_type_id: 'ct-1',
          class_type: {
            id: 'ct-1',
            name: 'Reformer',
            description: 'd',
            image_url: null,
            class_level: { name: 'Beginner' },
          },
          class_template: {
            week_day: 'WEDNESDAY',
            schedule_id: 'sch-1',
            is_peak_class: false,
          },
          bookings: [],
        },
        studio: {
          id: 'studio-1',
          name: 'Studio',
          city: 'NYC',
          timezone,
          booking_settings: {
            is_wait_list_enabled: true,
            wait_list_spaces: 2,
            time_table_weeks: 8,
            is_late_cancellation_charged: false,
            is_no_show_charged: false,
            cancel_limit: 60,
          },
        },
      } as never);

      prismaService.$queryRaw.mockResolvedValue([
        {
          class_size: 10,
          waitlist_seats: 2,
          is_wait_list_enabled: true,
          booked_slots: 0,
          class_id: 'template-1',
          schedule_id: 'sch-1',
          week_day: 'WEDNESDAY',
          start_time: '10:00',
          end_time: '10:45',
          is_peak_class: false,
          class_type_id: 'ct-1',
          name: 'Reformer',
          description: 'd',
          image_url: null,
          class_level: 'Beginner',
          start_date: new Date('2030-01-22T15:00:00.000Z'),
          end_date: new Date('2030-01-22T15:45:00.000Z'),
        },
      ]);

      const getClassInstancesSpy = jest
        .spyOn(service, 'getClassInstances')
        .mockResolvedValue([]);
      const enrichSpy = jest
        .spyOn(service, 'enrichWithAvailability')
        .mockResolvedValue([]);

      await service.getUpcomingSlots('booking-1', 'user-1');

      const localAnchor = toZonedTime(anchorDate, timezone);
      const targetDates = [0, 1, 2].map((index) =>
        format(addDays(localAnchor, (index + 1) * 7), 'yyyy-MM-dd'),
      );
      const expectedFirst = fromZonedTime(
        `${targetDates[0]}T00:00:00.000`,
        timezone,
      );
      const expectedLast = fromZonedTime(
        `${targetDates[2]}T23:59:59.999`,
        timezone,
      );

      expect(getClassInstancesSpy).toHaveBeenCalledWith(
        ['template-1'],
        expect.any(Date),
        expect.any(Date),
      );
      const [, start, end] = getClassInstancesSpy.mock.calls[0];
      expect(start.toISOString()).toBe(expectedFirst.toISOString());
      expect(end.toISOString()).toBe(expectedLast.toISOString());

      getClassInstancesSpy.mockRestore();
      enrichSpy.mockRestore();
    });

    it('queries for three weekly-spaced dates and returns a slot per date with the booked class times', async () => {
      const timezone = 'America/New_York';
      // Anchor: Wed 2030-01-15 07:00 local NY. Expected target dates:
      //   2030-01-22, 2030-01-29, 2030-02-05 (local NY calendar days)
      const anchorDate = new Date('2030-01-15T12:00:00.000Z');
      const startTime = '10:00';
      const endTime = '10:45';
      const classTypeId = 'ct-1';

      const localAnchor = toZonedTime(anchorDate, timezone);
      const targetDates = [0, 1, 2].map((index) =>
        format(addDays(localAnchor, (index + 1) * 7), 'yyyy-MM-dd'),
      );

      prismaService.booking.findUnique.mockResolvedValue({
        class: {
          id: 'class-1',
          start_time: startTime,
          end_time: endTime,
          start_date: anchorDate,
          end_date: anchorDate,
          class_size: 10,
          is_deleted: false,
          class_template_id: 'tmpl-1',
          class_type_id: classTypeId,
          class_type: {
            id: classTypeId,
            name: 'Reformer',
            description: 'd',
            image_url: null,
            class_level: { name: 'Beginner' },
          },
          class_template: {
            week_day: 'WEDNESDAY',
            schedule_id: 'sch-1',
            is_peak_class: false,
          },
          bookings: [],
        },
        studio: {
          id: 'studio-1',
          name: 'Studio',
          city: 'NYC',
          timezone,
          booking_settings: {
            is_wait_list_enabled: true,
            wait_list_spaces: 2,
            time_table_weeks: 8,
            is_late_cancellation_charged: false,
            is_no_show_charged: false,
            cancel_limit: 60,
          },
        },
      } as never);

      prismaService.$queryRaw.mockResolvedValue(
        targetDates.map((date, i) => ({
          class_size: 10,
          waitlist_seats: 2,
          is_wait_list_enabled: true,
          booked_slots: 0,
          class_id: `tmpl-${i}`,
          schedule_id: 'sch-1',
          week_day: 'WEDNESDAY',
          start_time: startTime,
          end_time: endTime,
          is_peak_class: false,
          class_type_id: classTypeId,
          name: 'Reformer',
          description: 'd',
          image_url: null,
          class_level: 'Beginner',
          start_date: fromZonedTime(`${date}T${startTime}:00.000`, timezone),
          end_date: fromZonedTime(`${date}T${endTime}:00.000`, timezone),
        })),
      );

      const getClassInstancesSpy = jest
        .spyOn(service, 'getClassInstances')
        .mockResolvedValue([]);
      const enrichSpy = jest
        .spyOn(service, 'enrichWithAvailability')
        .mockImplementation(async (classes) => classes as never);

      const result = await service.getUpcomingSlots('booking-1', 'user-1');

      // The datesCte embeds the three target dates as Prisma.sql parameters;
      // verify they surface on the composed Sql's values array.
      const sqlArg = prismaService.$queryRaw.mock.calls[0][0] as Prisma.Sql;
      expect(sqlArg.values).toEqual(expect.arrayContaining(targetDates));

      expect(result).toHaveLength(3);
      result.forEach((cls, i) => {
        expect(cls.start_time).toBe(startTime);
        expect(cls.end_time).toBe(endTime);
        const localDate = format(
          toZonedTime(cls.start_date, timezone),
          'yyyy-MM-dd',
        );
        expect(localDate).toBe(targetDates[i]);
      });

      getClassInstancesSpy.mockRestore();
      enrichSpy.mockRestore();
    });

    it('returns slots from two different schedules when the 3-week window crosses a schedule boundary', async () => {
      const timezone = 'America/New_York';
      // Anchor: Wed 2030-01-15. Target dates: 2030-01-22, 2030-01-29, 2030-02-05.
      // Simulate Schedule 1 covering through 2030-01-22 and Schedule 2 covering
      // the remaining two dates. The SQL would return one template per date,
      // with different schedule_id/class_id for rows that fall in the second
      // schedule's window.
      const anchorDate = new Date('2030-01-15T12:00:00.000Z');
      const startTime = '10:00';
      const endTime = '10:45';
      const classTypeId = 'ct-1';

      const localAnchor = toZonedTime(anchorDate, timezone);
      const targetDates = [0, 1, 2].map((index) =>
        format(addDays(localAnchor, (index + 1) * 7), 'yyyy-MM-dd'),
      );

      prismaService.booking.findUnique.mockResolvedValue({
        class: {
          id: 'class-1',
          start_time: startTime,
          end_time: endTime,
          start_date: anchorDate,
          end_date: anchorDate,
          class_size: 10,
          is_deleted: false,
          class_template_id: 'tmpl-s1',
          class_type_id: classTypeId,
          class_type: {
            id: classTypeId,
            name: 'Reformer',
            description: 'd',
            image_url: null,
            class_level: { name: 'Beginner' },
          },
          class_template: {
            week_day: 'WEDNESDAY',
            schedule_id: 'sch-1',
            is_peak_class: false,
          },
          bookings: [],
        },
        studio: {
          id: 'studio-1',
          name: 'Studio',
          city: 'NYC',
          timezone,
          booking_settings: {
            is_wait_list_enabled: true,
            wait_list_spaces: 2,
            time_table_weeks: 8,
            is_late_cancellation_charged: false,
            is_no_show_charged: false,
            cancel_limit: 60,
          },
        },
      } as never);

      const perDateRows = [
        { schedule_id: 'sch-1', class_id: 'tmpl-s1' },
        { schedule_id: 'sch-2', class_id: 'tmpl-s2' },
        { schedule_id: 'sch-2', class_id: 'tmpl-s2' },
      ];

      prismaService.$queryRaw.mockResolvedValue(
        targetDates.map((date, i) => ({
          class_size: 10,
          waitlist_seats: 2,
          is_wait_list_enabled: true,
          booked_slots: 0,
          class_id: perDateRows[i].class_id,
          schedule_id: perDateRows[i].schedule_id,
          week_day: 'WEDNESDAY',
          start_time: startTime,
          end_time: endTime,
          is_peak_class: false,
          class_type_id: classTypeId,
          name: 'Reformer',
          description: 'd',
          image_url: null,
          class_level: 'Beginner',
          start_date: fromZonedTime(`${date}T${startTime}:00.000`, timezone),
          end_date: fromZonedTime(`${date}T${endTime}:00.000`, timezone),
        })),
      );

      const getClassInstancesSpy = jest
        .spyOn(service, 'getClassInstances')
        .mockResolvedValue([]);
      const enrichSpy = jest
        .spyOn(service, 'enrichWithAvailability')
        .mockImplementation(async (classes) => classes as never);

      const result = await service.getUpcomingSlots('booking-1', 'user-1');

      const [passedTemplateIds] = getClassInstancesSpy.mock.calls[0];
      expect(passedTemplateIds).toEqual(['tmpl-s1', 'tmpl-s2']);

      expect(result).toHaveLength(3);
      expect(result[0].schedule_id).toBe('sch-1');
      expect(result[0].class_id).toBe('tmpl-s1');
      expect(result[1].schedule_id).toBe('sch-2');
      expect(result[1].class_id).toBe('tmpl-s2');
      expect(result[2].schedule_id).toBe('sch-2');
      expect(result[2].class_id).toBe('tmpl-s2');

      result.forEach((cls, i) => {
        const localDate = format(
          toZonedTime(cls.start_date, timezone),
          'yyyy-MM-dd',
        );
        expect(localDate).toBe(targetDates[i]);
      });

      getClassInstancesSpy.mockRestore();
      enrichSpy.mockRestore();
    });

    const buildBookingDataForWindowTest = (
      anchorDate: Date,
      timezone: string,
      timeTableWeeks: number,
    ) => ({
      class: {
        id: 'class-1',
        start_time: '10:00',
        end_time: '10:45',
        start_date: anchorDate,
        end_date: anchorDate,
        class_size: 10,
        is_deleted: false,
        class_template_id: 'tmpl-1',
        class_type_id: 'ct-1',
        class_type: {
          id: 'ct-1',
          name: 'Reformer',
          description: 'd',
          image_url: null,
          class_level: { name: 'Beginner' },
        },
        class_template: {
          week_day: 'WEDNESDAY',
          schedule_id: 'sch-1',
          is_peak_class: false,
        },
        bookings: [],
      },
      studio: {
        id: 'studio-1',
        name: 'Studio',
        city: 'NYC',
        timezone,
        booking_settings: {
          is_wait_list_enabled: true,
          wait_list_spaces: 2,
          time_table_weeks: timeTableWeeks,
          is_late_cancellation_charged: false,
          is_no_show_charged: false,
          cancel_limit: 60,
        },
      },
    });

    it('caps the weekly date count to the studio booking window when the window is smaller than the default lookahead', async () => {
      // freezeTime() pins now to 2030-01-01T00:00:00Z. With anchor = now and a
      // 2-week booking window, only weeks +1 and +2 fit inside the window so
      // the lookahead must shrink from the default 3 to 2.
      const timezone = 'UTC';
      const anchorDate = new Date('2030-01-01T00:00:00.000Z');

      prismaService.booking.findUnique.mockResolvedValue(
        buildBookingDataForWindowTest(anchorDate, timezone, 2) as never,
      );
      prismaService.$queryRaw.mockResolvedValue([]);

      const enrichSpy = jest
        .spyOn(service, 'enrichWithAvailability')
        .mockResolvedValue([]);

      await service.getUpcomingSlots('booking-1', 'user-1');

      const sqlArg = prismaService.$queryRaw.mock.calls[0][0] as Prisma.Sql;
      expect(sqlArg.values).toEqual(
        expect.arrayContaining(['2030-01-08', '2030-01-15']),
      );
      expect(sqlArg.values).not.toEqual(
        expect.arrayContaining(['2030-01-22']),
      );

      enrichSpy.mockRestore();
    });

    it('returns fewer dates as the booked class approaches the booking window edge', async () => {
      // now = 2030-01-01, time_table_weeks = 4 → window ends 2030-01-29.
      // Anchor sits 2 weeks out, so only 2 weekly slots remain inside the window.
      const timezone = 'UTC';
      const anchorDate = new Date('2030-01-15T00:00:00.000Z');

      prismaService.booking.findUnique.mockResolvedValue(
        buildBookingDataForWindowTest(anchorDate, timezone, 4) as never,
      );
      prismaService.$queryRaw.mockResolvedValue([]);

      const enrichSpy = jest
        .spyOn(service, 'enrichWithAvailability')
        .mockResolvedValue([]);

      await service.getUpcomingSlots('booking-1', 'user-1');

      const sqlArg = prismaService.$queryRaw.mock.calls[0][0] as Prisma.Sql;
      expect(sqlArg.values).toEqual(
        expect.arrayContaining(['2030-01-22', '2030-01-29']),
      );
      expect(sqlArg.values).not.toEqual(
        expect.arrayContaining(['2030-02-05']),
      );

      enrichSpy.mockRestore();
    });

    it('returns an empty array without querying when the booked class sits beyond the booking window edge', async () => {
      // now = 2030-01-01, time_table_weeks = 1 → window ends 2030-01-08.
      // Anchor at 2030-01-15 is past the window; no future weekly slot fits.
      const timezone = 'UTC';
      const anchorDate = new Date('2030-01-15T00:00:00.000Z');

      prismaService.booking.findUnique.mockResolvedValue(
        buildBookingDataForWindowTest(anchorDate, timezone, 1) as never,
      );

      const getClassInstancesSpy = jest.spyOn(service, 'getClassInstances');
      const enrichSpy = jest.spyOn(service, 'enrichWithAvailability');

      const result = await service.getUpcomingSlots('booking-1', 'user-1');

      expect(result).toEqual([]);
      expect(prismaService.$queryRaw).not.toHaveBeenCalled();
      expect(getClassInstancesSpy).not.toHaveBeenCalled();
      expect(enrichSpy).not.toHaveBeenCalled();

      getClassInstancesSpy.mockRestore();
      enrichSpy.mockRestore();
    });
  });

  describe('getNextWeeklyDates', () => {
    const invokeGetNextWeeklyDates = (
      anchorDate: Date,
      timezone: string,
      count?: number,
    ) =>
      (
        service as unknown as {
          getNextWeeklyDates: (
            anchor: Date,
            tz: string,
            count?: number,
          ) => string[];
        }
      ).getNextWeeklyDates(anchorDate, timezone, count);

    // DST regression guards: if date-fns ever ships a mutation bug similar to
    // the one observed in dayjs around DST transitions, these assertions break.

    it('returns correct local dates when window starts on US spring-forward day (America/New_York)', () => {
      // DST starts Sunday 2026-03-08 at 02:00 local (clock jumps to 03:00).
      const anchorDate = new Date('2026-03-01T12:00:00.000Z');

      const result = invokeGetNextWeeklyDates(
        anchorDate,
        'America/New_York',
        3,
      );

      expect(result).toEqual(['2026-03-08', '2026-03-15', '2026-03-22']);
    });

    it('returns correct local dates when window starts on US fall-back day (America/New_York)', () => {
      // DST ends Sunday 2026-11-01 at 02:00 local (clock falls back to 01:00).
      const anchorDate = new Date('2026-10-25T12:00:00.000Z');

      const result = invokeGetNextWeeklyDates(
        anchorDate,
        'America/New_York',
        3,
      );

      expect(result).toEqual(['2026-11-01', '2026-11-08', '2026-11-15']);
    });

    it('uses the local calendar day when UTC has already rolled forward, across DST (America/Los_Angeles)', () => {
      // Anchor is 2026-03-07 22:30 local PT (Saturday) while UTC is already
      // on 2026-03-08. DST starts the very next day at 02:00 local.
      const anchorDate = new Date('2026-03-08T06:30:00.000Z');

      const result = invokeGetNextWeeklyDates(
        anchorDate,
        'America/Los_Angeles',
        3,
      );

      expect(result).toEqual(['2026-03-14', '2026-03-21', '2026-03-28']);
    });

    it('returns correct local dates across Southern-hemisphere DST end (Australia/Sydney)', () => {
      // DST ends Sunday 2026-04-05 at 03:00 local (clock falls back to 02:00).
      // 2026-03-28T13:00Z is ~2026-03-29 00:00 local Sydney.
      const anchorDate = new Date('2026-03-28T13:00:00.000Z');

      const result = invokeGetNextWeeklyDates(
        anchorDate,
        'Australia/Sydney',
        3,
      );

      expect(result).toEqual(['2026-04-05', '2026-04-12', '2026-04-19']);
    });
  });
});

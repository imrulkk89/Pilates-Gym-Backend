import {
  BadRequestException,
  ForbiddenException,
  HttpException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { CreditType, Prisma, PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
import { BookingHelperService } from './booking-helper.service';
import { BookingService } from './booking.service';
import { WaitlistService } from './waitlist.service';
import {
  buildBooking,
  buildBookingSettings,
  buildClassInstance,
  buildCreateBookingDto,
  buildCreditTransaction,
  buildFullBooking,
  buildStudio,
  buildSubscription,
  buildUser,
  buildUserWithSubscription,
} from 'test/factories';
import {
  mockActivityService,
  mockAnalyticsService,
  mockChargebeeService,
  mockConfigService,
  mockCreditHistoryService,
  mockHelperService,
  mockInvoiceService,
  mockNotificationsService,
  mockPrismaService,
  mockSchedulerService,
  mockSocketlabsService,
  mockStudioService,
} from 'test/utils/mock-providers';
import { freezeTime } from 'test/utils/freeze-time';
import { PrismaService } from 'src/prisma/prisma.service';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { ActivityService } from 'src/activity/activity.service';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SchedulerService } from 'src/scheduler/scheduler.service';

describe('BookingService', () => {
  let service: BookingService;
  let prismaService: DeepMockProxy<PrismaClient>;
  let socketlabsService: jest.Mocked<SocketlabsService>;
  let bookingHelperService: {
    isClassAfterSubscriptionEndDate: jest.Mock;
    canUserBookClass: jest.Mock;
    isCreditAvailable: jest.Mock;
    getAdjustedDateRange: jest.Mock;
  };
  let creditHistoryService: jest.Mocked<CreditHistoryService>;
  let activityService: jest.Mocked<ActivityService>;
  let analyticsService: jest.Mocked<AnalyticsService>;
  let schedulerService: jest.Mocked<SchedulerService>;

  freezeTime();

  beforeEach(async () => {
    bookingHelperService = {
      isClassAfterSubscriptionEndDate: jest.fn(),
      canUserBookClass: jest.fn(),
      isCreditAvailable: jest.fn(),
      getAdjustedDateRange: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingService,
        mockPrismaService(),
        mockSocketlabsService(),
        mockConfigService({
          get: jest.fn().mockReturnValue('https://client.example.com'),
        }),
        mockCreditHistoryService(),
        mockChargebeeService(),
        {
          provide: WaitlistService,
          useValue: {
            addWaitlistBooking: jest.fn(),
            getInOrderedWaitlist: jest.fn(),
            emptyWaitlistStack: jest.fn(),
            getCurrentWaitlist: jest.fn(),
          },
        },
        mockActivityService(),
        mockAnalyticsService(),
        {
          provide: BookingHelperService,
          useValue: bookingHelperService,
        },
        mockInvoiceService(),
        mockSchedulerService(),
        mockHelperService(),
        mockNotificationsService(),
        mockStudioService(),
      ],
    }).compile();

    service = module.get(BookingService);
    prismaService = module.get(PrismaService);
    socketlabsService = module.get(SocketlabsService);
    creditHistoryService = module.get(CreditHistoryService);
    activityService = module.get(ActivityService);
    analyticsService = module.get(AnalyticsService);
    schedulerService = module.get(SchedulerService);
  });

  describe('create', () => {
    it('creates booking when class has capacity and credits are available', async () => {
      const dto = buildCreateBookingDto({
        date: new Date('2030-01-10T00:00:00.000Z'),
      });
      const classInstance = buildClassInstance({
        id: dto.class_id,
        is_deleted: false,
      });
      const user = buildUserWithSubscription({
        id: 'user-1',
        subscription: buildSubscription() as any,
      });
      const createdBooking: any = {
        ...buildFullBooking({
          id: 'booking-1',
          class_id: dto.class_id,
          studio_id: dto.studio_id,
          user_id: 'user-1',
          date: dto.date,
          credit_history_id: 'credit-history-1',
          is_waitlist: false,
        }),
        user,
      };

      bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
        false,
      );
      prismaService.classInstance.findUnique.mockResolvedValue(classInstance);
      prismaService.booking.findFirst.mockResolvedValue(null);
      prismaService.$queryRaw.mockResolvedValue([]);
      prismaService.user.findUnique.mockResolvedValue(user as any);
      bookingHelperService.canUserBookClass.mockResolvedValue(true);
      bookingHelperService.isCreditAvailable.mockResolvedValue(true);
      creditHistoryService.create.mockResolvedValue(
        buildCreditTransaction({ id: 'credit-history-1' }),
      );
      prismaService.booking.create.mockResolvedValue(createdBooking);
      activityService.create.mockResolvedValue({ id: 'activity-1' } as any);
      analyticsService.track.mockResolvedValue(undefined);
      schedulerService.createOrUpdateSchedule.mockResolvedValue({
        id: 'job-1',
      } as any);
      socketlabsService.sendBookingSuccessEmail.mockResolvedValue(undefined);

      const result = await service.create('user-1', dto);

      expect(result).toEqual(createdBooking);
      expect(prismaService.booking.create).toHaveBeenCalled();
      expect(creditHistoryService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: 'user-1',
          reason: 'booking',
        }),
      );
    });

    it('throws when class is after subscription end date', async () => {
      bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
        true,
      );

      await expect(
        service.create('user-1', buildCreateBookingDto()),
      ).rejects.toThrow(
        'Unable to Book: Class is after your subscription ends!',
      );
    });

    it('throws when class instance is deleted', async () => {
      bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
        false,
      );
      prismaService.classInstance.findUnique.mockResolvedValue(
        buildClassInstance({ is_deleted: true }),
      );

      await expect(
        service.create('user-1', buildCreateBookingDto()),
      ).rejects.toThrow('This class has been deleted!');
    });

    it('throws when user is already booked into class', async () => {
      bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
        false,
      );
      prismaService.classInstance.findUnique.mockResolvedValue(
        buildClassInstance({ is_deleted: false }),
      );
      prismaService.booking.findFirst.mockResolvedValue(buildBooking());

      await expect(
        service.create('user-1', buildCreateBookingDto()),
      ).rejects.toThrow('You are already booked into this class!');
    });

    it('throws when class is full and booking is not waitlist', async () => {
      bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
        false,
      );
      prismaService.classInstance.findUnique.mockResolvedValue(
        buildClassInstance({ is_deleted: false }),
      );
      prismaService.booking.findFirst.mockResolvedValue(null);
      prismaService.$queryRaw.mockResolvedValue([
        {
          booked_slots: 10,
          class_size: 10,
        },
      ]);

      await expect(
        service.create('user-1', buildCreateBookingDto({ is_waitlist: false })),
      ).rejects.toThrow('Class no longer has any open slots');
    });

    it('throws when credits are insufficient for non-purchased booking', async () => {
      const dto = buildCreateBookingDto({ credit_type: CreditType.REGULAR });
      const user = buildUserWithSubscription({
        id: 'user-1',
        subscription: buildSubscription() as any,
      });

      bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
        false,
      );
      prismaService.classInstance.findUnique.mockResolvedValue(
        buildClassInstance({ is_deleted: false }),
      );
      prismaService.booking.findFirst.mockResolvedValue(null);
      prismaService.$queryRaw.mockResolvedValue([]);
      prismaService.user.findUnique.mockResolvedValue(user as any);
      bookingHelperService.canUserBookClass.mockResolvedValue(true);
      bookingHelperService.isCreditAvailable.mockResolvedValue(false);

      await expect(service.create('user-1', dto)).rejects.toThrow(
        'Insufficient credits!',
      );
    });

    it('creates waitlist booking and assigns next waitlist position', async () => {
      const dto = buildCreateBookingDto({
        is_waitlist: true,
        date: new Date('2030-01-10T00:00:00.000Z'),
      });
      const user = buildUserWithSubscription({
        id: 'user-1',
        subscription: buildSubscription() as any,
      });
      const waitlistBooking: any = {
        ...buildFullBooking({
          id: 'booking-waitlist-1',
          class_id: dto.class_id,
          studio_id: dto.studio_id,
          user_id: 'user-1',
          date: dto.date,
          is_waitlist: true,
          waitlist_position: 3,
          credit_history_id: null,
        }),
        user,
      };

      bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
        false,
      );
      prismaService.classInstance.findUnique.mockResolvedValue(
        buildClassInstance({ id: dto.class_id, is_deleted: false }),
      );
      prismaService.booking.findFirst.mockResolvedValue(null);
      prismaService.$queryRaw.mockResolvedValue([
        {
          is_wait_list_enabled: true,
          wait_list_spaces: 4,
          waitlist_position: 2,
          class_size: 10,
          booked_slots: 10,
        },
      ]);
      prismaService.user.findUnique.mockResolvedValue(user as any);
      bookingHelperService.canUserBookClass.mockResolvedValue(true);
      bookingHelperService.isCreditAvailable.mockResolvedValue(true);
      prismaService.booking.create.mockResolvedValue(waitlistBooking);
      activityService.create.mockResolvedValue({ id: 'activity-1' } as any);
      analyticsService.track.mockResolvedValue(undefined);
      socketlabsService.sendWaitlistJoinedEmail.mockResolvedValue(undefined);

      const result = await service.create('user-1', dto);

      expect(result.is_waitlist).toBe(true);
      expect(result.waitlist_position).toBe(3);
      expect(prismaService.booking.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            waitlist_position: 3,
          }),
        }),
      );
      expect(creditHistoryService.create).not.toHaveBeenCalled();
      expect(schedulerService.createOrUpdateSchedule).not.toHaveBeenCalled();
    });
  });

  describe('updateCalendarEventId', () => {
    const buildP2025Error = () =>
      new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: 'test',
      });

    it('should update calendar_event_id when booking belongs to user', async () => {
      prismaService.booking.update.mockResolvedValue(
        buildBooking({
          user_id: 'user-1',
          calendar_event_id: 'ios-event-1',
        }),
      );

      const result = await service.updateCalendarEventId(
        'user-1',
        'booking-1',
        'ios-event-1',
      );

      expect(prismaService.booking.update).toHaveBeenCalledWith({
        where: { id: 'booking-1', user_id: 'user-1', deleted_at: null },
        data: { calendar_event_id: 'ios-event-1' },
      });
      expect(result.calendar_event_id).toBe('ios-event-1');
    });

    it('clears calendar_event_id when null is passed', async () => {
      prismaService.booking.update.mockResolvedValue(
        buildBooking({ calendar_event_id: null }),
      );

      await service.updateCalendarEventId('user-1', 'booking-1', null);

      expect(prismaService.booking.update).toHaveBeenCalledWith({
        where: { id: 'booking-1', user_id: 'user-1', deleted_at: null },
        data: { calendar_event_id: null },
      });
    });

    it('throws ForbiddenException when user does not own booking', async () => {
      prismaService.booking.update.mockRejectedValue(buildP2025Error());
      prismaService.booking.findUnique.mockResolvedValue(
        buildBooking({ user_id: 'other-user' }),
      );

      await expect(
        service.updateCalendarEventId('user-1', 'booking-1', 'e1'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws BadRequestException when booking is cancelled', async () => {
      prismaService.booking.update.mockRejectedValue(buildP2025Error());
      prismaService.booking.findUnique.mockResolvedValue(
        buildBooking({
          user_id: 'user-1',
          deleted_at: new Date('2030-01-01T00:00:00.000Z'),
        }),
      );

      await expect(
        service.updateCalendarEventId('user-1', 'booking-1', 'e1'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('findById', () => {
    it('returns booking with computed booked_slots and is_class_full', async () => {
      prismaService.booking.findUniqueOrThrow.mockResolvedValue({
        ...buildFullBooking(),
        class: {
          ...buildClassInstance({ class_size: 10 }),
          _count: {
            bookings: 10,
          },
          class_type: {
            id: 'class-type-1',
            class_level_id: null,
            name: 'Foundation',
            description: 'Foundation',
            image_url: 'https://example.com/class.jpg',
            is_visible: true,
            created_at: new Date(),
            updated_at: new Date(),
            deleted_at: null,
            class_level: null,
          },
        },
        credit_record: null,
        rating: null,
      } as any);

      const result = await service.findById('booking-1');

      expect(result.class.booked_slots).toBe(10);
      expect(result.class.is_class_full).toBe(true);
    });
  });

  describe('findAll', () => {
    it('applies date, limit, and order filters', async () => {
      prismaService.subscription.findFirst.mockResolvedValue({
        studio: { timezone: 'Australia/Sydney' },
      } as any);
      prismaService.booking.findMany.mockResolvedValue([]);

      await service.findAll('user-1', {
        startDate: '2030-01-01',
        endDate: '2030-01-31',
        limit: 5,
        order: 'desc',
      });

      const query = prismaService.booking.findMany.mock.calls[0][0] as any;
      expect(query.take).toBe(5);
      expect(query.orderBy).toEqual({ date: 'desc' });
      expect(query.where.date.gte).toBeInstanceOf(Date);
      expect(query.where.date.lte).toBeInstanceOf(Date);
    });

    it('applies active=false filter to include only past classes', async () => {
      prismaService.booking.findMany.mockResolvedValue([]);

      await service.findAll('user-1', { active: false });

      const query = prismaService.booking.findMany.mock.calls[0][0] as any;
      expect(query.where.date.lt).toBeInstanceOf(Date);
    });
  });

  describe('removeSingleBooking', () => {
    it('removes booking and sends cancellation email', async () => {
      const removedBooking: any = {
        ...buildFullBooking({
          date: new Date('2030-01-12T12:00:00.000Z'),
        }),
        user: buildUser(),
        studio: {
          ...buildStudio({ timezone: 'Australia/Sydney' }),
          booking_settings: buildBookingSettings(),
        },
      };

      const removeBookingSpy = jest
        .spyOn(service as any, 'removeBooking')
        .mockResolvedValue(removedBooking);
      socketlabsService.sendBookingCancelEmail.mockResolvedValue(undefined);

      const result = await service.removeSingleBooking('booking-1');

      expect(removeBookingSpy).toHaveBeenCalledWith('booking-1', {
        isRescheduled: false,
      });
      expect(socketlabsService.sendBookingCancelEmail).toHaveBeenCalledWith(
        removedBooking.user,
        expect.objectContaining({
          studio_name: removedBooking.studio.name,
        }),
      );
      expect(result).toBe(removedBooking);
    });

    it('wraps internal remove errors in HttpException', async () => {
      jest
        .spyOn(service as any, 'removeBooking')
        .mockRejectedValue(new Error('remove failure'));

      const removePromise = service.removeSingleBooking('booking-1');
      await expect(removePromise).rejects.toBeInstanceOf(HttpException);
      await expect(removePromise).rejects.toThrow('remove failure');
    });
  });

  describe('rescheduleBooking', () => {
    const rescheduleDto = {
      old_booking_id: 'booking-old',
      class_id: 'class-instance-2',
      studio_id: 'studio-1',
      date: new Date('2030-01-15T00:00:00.000Z'),
      is_waitlist: false,
      instance: true,
    };

    it('throws BadRequestException when old booking credit type is PURCHASED', async () => {
      prismaService.booking.findUniqueOrThrow.mockResolvedValue({
        ...buildFullBooking({ id: 'booking-old', user_id: 'user-1' }),
        credit_record: buildCreditTransaction({
          credit_type: CreditType.PURCHASED,
        }),
      } as any);

      await expect(
        service.rescheduleBooking('user-1', rescheduleDto),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.rescheduleBooking('user-1', rescheduleDto),
      ).rejects.toThrow('Purchased bookings cannot be rescheduled.');
    });

    it('preserves NONEXPIRING credit type when rescheduling', async () => {
      prismaService.booking.findUniqueOrThrow.mockResolvedValue({
        ...buildFullBooking({ id: 'booking-old', user_id: 'user-1' }),
        credit_record: buildCreditTransaction({
          credit_type: CreditType.NONEXPIRING,
        }),
      } as any);

      const removeBookingSpy = jest
        .spyOn(service as any, 'removeBooking')
        .mockResolvedValue(buildFullBooking({ id: 'booking-old' }));
      const createSpy = jest
        .spyOn(service, 'create')
        .mockResolvedValue(buildFullBooking({ id: 'booking-new' }) as any);

      analyticsService.track.mockResolvedValue(undefined);
      prismaService.user.findUniqueOrThrow.mockResolvedValue(
        buildUser() as any,
      );

      await service.rescheduleBooking('user-1', rescheduleDto);

      expect(removeBookingSpy).toHaveBeenCalledWith('booking-old', {
        isRescheduled: true,
      });
      expect(createSpy).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ credit_type: CreditType.NONEXPIRING }),
      );
    });

    it('passes REGULAR credit type when rescheduling a REGULAR booking', async () => {
      prismaService.booking.findUniqueOrThrow.mockResolvedValue({
        ...buildFullBooking({ id: 'booking-old', user_id: 'user-1' }),
        credit_record: buildCreditTransaction({
          credit_type: CreditType.REGULAR,
        }),
      } as any);

      jest
        .spyOn(service as any, 'removeBooking')
        .mockResolvedValue(buildFullBooking({ id: 'booking-old' }));
      const createSpy = jest
        .spyOn(service, 'create')
        .mockResolvedValue(buildFullBooking({ id: 'booking-new' }) as any);

      analyticsService.track.mockResolvedValue(undefined);
      prismaService.user.findUniqueOrThrow.mockResolvedValue(
        buildUser() as any,
      );

      await service.rescheduleBooking('user-1', rescheduleDto);

      expect(createSpy).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ credit_type: CreditType.REGULAR }),
      );
    });
  });
});

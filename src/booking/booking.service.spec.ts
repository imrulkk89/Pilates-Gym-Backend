import {
  BadRequestException,
  HttpException,
  HttpStatus,
  ForbiddenException,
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
  buildClassTemplate,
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

    describe('class instance materialisation', () => {
      const buildTemplateSlotScenario = (
        overrides: {
          createdInstanceId?: string;
          dtoStudioId?: string;
          templateStudioId?: string;
        } = {},
      ) => {
        const timezone = 'Australia/Melbourne';
        const slotDate = new Date('2030-01-10T23:00:00.000Z');
        const dto = buildCreateBookingDto({
          class_id: 'class-template-1',
          date: slotDate,
          instance: false,
          studio_id: overrides.dtoStudioId ?? 'studio-1',
        });
        const templateStudioId = overrides.templateStudioId ?? dto.studio_id;
        const classTemplate = {
          ...buildClassTemplate({
            id: dto.class_id,
            class_type_id: 'class-type-1',
            start_time: '10:00',
            end_time: '10:45',
          }),
          schedule: {
            studio: buildStudio({
              id: templateStudioId,
              timezone,
            }),
          },
        };
        const bookingSettings = buildBookingSettings({
          studio_id: templateStudioId,
          class_size: 12,
        });
        const createdInstance = buildClassInstance({
          id: overrides.createdInstanceId ?? 'class-instance-created',
          class_template_id: dto.class_id,
          class_type_id: classTemplate.class_type_id,
          start_date: slotDate,
          end_date: new Date('2030-01-10T23:45:00.000Z'),
          is_deleted: false,
        });
        const user = buildUserWithSubscription({
          id: 'user-1',
          subscription: buildSubscription() as any,
        });
        const createdBooking: any = {
          ...buildFullBooking({
            id: 'booking-1',
            class_id: createdInstance.id,
            studio_id: dto.studio_id,
            user_id: 'user-1',
            date: dto.date,
            credit_history_id: 'credit-history-1',
            is_waitlist: false,
          }),
          user,
        };

        return {
          bookingSettings,
          classTemplate,
          createdBooking,
          createdInstance,
          dto,
          slotDate,
          user,
        };
      };

      const buildMaterialisationTx = ({
        bookingSettings,
        classTemplate,
        createdInstance,
        events,
        existingInstances = [],
      }: {
        bookingSettings?: ReturnType<typeof buildBookingSettings> | null;
        classTemplate:
          | (ReturnType<typeof buildClassTemplate> & {
              schedule: { studio: ReturnType<typeof buildStudio> };
            })
          | null;
        createdInstance?: ReturnType<typeof buildClassInstance>;
        events?: string[];
        existingInstances?: ReturnType<typeof buildClassInstance>[];
      }) => ({
        $executeRaw: jest.fn().mockResolvedValue(1),
        classTemplate: {
          findUnique: jest.fn().mockResolvedValue(classTemplate),
        },
        classInstance: {
          findMany: jest.fn().mockResolvedValue(existingInstances),
          create: jest.fn().mockImplementation(async () => {
            events?.push('classInstance.create');
            return createdInstance;
          }),
        },
        booking: {
          create: jest.fn(),
        },
        bookingSettings: {
          findUnique: jest.fn().mockResolvedValue(bookingSettings),
        },
      });

      const mockTemplateSlotTransaction = (
        tx: ReturnType<typeof buildMaterialisationTx>,
        events?: string[],
      ) => {
        prismaService.$transaction.mockImplementation(async (callback) => {
          events?.push('transaction:start');
          const result = await callback(tx as any);
          events?.push('transaction:end');
          return result;
        });
      };

      const mockSuccessfulBookingFlow = ({
        createdBooking,
        events,
        user,
      }: {
        createdBooking: any;
        events?: string[];
        user: ReturnType<typeof buildUserWithSubscription>;
      }) => {
        bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
          false,
        );
        prismaService.booking.findFirst.mockResolvedValue(null);
        prismaService.$queryRaw.mockResolvedValue([]);
        prismaService.user.findUnique.mockResolvedValue(user as any);
        bookingHelperService.canUserBookClass.mockResolvedValue(true);
        bookingHelperService.isCreditAvailable.mockResolvedValue(true);
        creditHistoryService.create.mockResolvedValue(
          buildCreditTransaction({ id: 'credit-history-1' }),
        );
        (prismaService.booking.create as jest.Mock).mockImplementation(
          async () => {
            events?.push('booking.create');
            return createdBooking;
          },
        );
        activityService.create.mockResolvedValue({ id: 'activity-1' } as any);
        analyticsService.track.mockResolvedValue(undefined);
        schedulerService.createOrUpdateSchedule.mockResolvedValue({
          id: 'job-1',
        } as any);
        socketlabsService.sendBookingSuccessEmail.mockResolvedValue(undefined);
      };

      it('materialises a class instance under a transaction-scoped lock when no instance exists for the template slot', async () => {
        const {
          bookingSettings,
          classTemplate,
          createdBooking,
          createdInstance,
          dto,
          slotDate,
          user,
        } = buildTemplateSlotScenario({
          dtoStudioId: 'template-studio-1',
          templateStudioId: 'template-studio-1',
        });
        const tx = buildMaterialisationTx({
          bookingSettings,
          classTemplate,
          createdInstance,
        });

        mockTemplateSlotTransaction(tx);
        mockSuccessfulBookingFlow({ createdBooking, user });

        await expect(service.create('user-1', dto)).resolves.toEqual(
          createdBooking,
        );

        expect(prismaService.$transaction).toHaveBeenCalledTimes(1);
        expect(prismaService.$transaction).toHaveBeenCalledWith(
          expect.any(Function),
          {
            timeout: 10_000,
            maxWait: 5_000,
            isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          },
        );
        expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
        expect(tx.$executeRaw.mock.calls[0][0].join('')).toContain(
          'pg_advisory_xact_lock',
        );
        expect(tx.bookingSettings.findUnique).toHaveBeenCalledWith({
          where: { studio_id: classTemplate.schedule.studio.id },
        });
        expect(tx.classInstance.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              class_template_id: dto.class_id,
              start_date: slotDate,
              class_size: bookingSettings.class_size,
            }),
          }),
        );
        expect(prismaService.booking.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              class_id: createdInstance.id,
            }),
          }),
        );
      });

      it('throws a BadRequestException when the class template does not exist', async () => {
        const { dto } = buildTemplateSlotScenario();
        const tx = buildMaterialisationTx({
          classTemplate: null,
        });

        bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
          false,
        );
        mockTemplateSlotTransaction(tx);

        const createPromise = service.create('user-1', dto);
        await expect(createPromise).rejects.toThrow(BadRequestException);
        await expect(createPromise).rejects.toThrow(
          'No Class Template found. Cannot create booking',
        );
        expect(tx.$executeRaw).not.toHaveBeenCalled();
        expect(tx.classInstance.create).not.toHaveBeenCalled();
      });

      it('throws a BadRequestException when the selected studio does not match the class template studio', async () => {
        const { classTemplate, dto } = buildTemplateSlotScenario({
          dtoStudioId: 'selected-studio-1',
          templateStudioId: 'template-studio-1',
        });
        const tx = buildMaterialisationTx({
          classTemplate,
        });

        bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
          false,
        );
        mockTemplateSlotTransaction(tx);

        const createPromise = service.create('user-1', dto);
        await expect(createPromise).rejects.toThrow(BadRequestException);
        await expect(createPromise).rejects.toThrow(
          'Class Template does not belong to the selected studio. Cannot create booking',
        );
        expect(tx.$executeRaw).not.toHaveBeenCalled();
        expect(tx.classInstance.create).not.toHaveBeenCalled();
      });

      it('throws a BadRequestException when the class template studio has no booking settings', async () => {
        const { classTemplate, createdInstance, dto } =
          buildTemplateSlotScenario();
        const tx = buildMaterialisationTx({
          bookingSettings: null,
          classTemplate,
          createdInstance,
        });

        bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
          false,
        );
        mockTemplateSlotTransaction(tx);

        const createPromise = service.create('user-1', dto);
        await expect(createPromise).rejects.toThrow(BadRequestException);
        await expect(createPromise).rejects.toThrow(
          'No booking settings found for Class Template studio. Cannot create booking',
        );
        expect(tx.classInstance.create).not.toHaveBeenCalled();
      });

      it('uses an active class instance when a cancelled duplicate exists for the template slot', async () => {
        const {
          classTemplate,
          createdBooking,
          createdInstance,
          dto,
          slotDate,
          user,
        } = buildTemplateSlotScenario({
          createdInstanceId: 'class-instance-active',
        });
        const cancelledInstance = buildClassInstance({
          id: 'class-instance-cancelled',
          class_template_id: dto.class_id,
          start_date: slotDate,
          is_deleted: true,
        });
        const tx = buildMaterialisationTx({
          classTemplate,
          existingInstances: [cancelledInstance, createdInstance],
        });

        mockTemplateSlotTransaction(tx);
        mockSuccessfulBookingFlow({ createdBooking, user });

        await expect(service.create('user-1', dto)).resolves.toEqual(
          createdBooking,
        );

        expect(tx.classInstance.create).not.toHaveBeenCalled();
        expect(prismaService.booking.create).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              class_id: createdInstance.id,
            }),
          }),
        );
      });

      it('does not rematerialise a class instance when only cancelled instances exist for the template slot', async () => {
        const { classTemplate, dto, slotDate } = buildTemplateSlotScenario();
        const cancelledInstance = buildClassInstance({
          id: 'class-instance-cancelled',
          class_template_id: dto.class_id,
          start_date: slotDate,
          is_deleted: true,
        });
        const tx = buildMaterialisationTx({
          classTemplate,
          existingInstances: [cancelledInstance],
        });

        bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
          false,
        );
        mockTemplateSlotTransaction(tx);

        await expect(service.create('user-1', dto)).rejects.toThrow(
          'This class has been deleted!',
        );
        expect(tx.classInstance.create).not.toHaveBeenCalled();
        expect(prismaService.booking.create).not.toHaveBeenCalled();
      });

      it('keeps the transaction scope limited to class instance materialisation', async () => {
        const events: string[] = [];
        const {
          bookingSettings,
          classTemplate,
          createdBooking,
          createdInstance,
          dto,
          user,
        } = buildTemplateSlotScenario();
        const tx = buildMaterialisationTx({
          bookingSettings,
          classTemplate,
          createdInstance,
          events,
        });

        mockTemplateSlotTransaction(tx, events);
        mockSuccessfulBookingFlow({ createdBooking, events, user });

        await service.create('user-1', dto);

        expect(tx.booking.create).not.toHaveBeenCalled();
        expect(events).toEqual([
          'transaction:start',
          'classInstance.create',
          'transaction:end',
          'booking.create',
        ]);
      });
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

    it('persists booking with the selected class instance id and slot date', async () => {
      // Slot the user picked from getUpcomingSlots: local NY day 2030-01-22 10:00-10:45.
      const timezone = 'America/New_York';
      const slotLocalDate = '2030-01-22';
      const slotStartTime = '10:00';
      const slotEndTime = '10:45';
      const slotDate = new Date(
        `${slotLocalDate}T${slotStartTime}:00.000-05:00`,
      );
      const slotEndDate = new Date(
        `${slotLocalDate}T${slotEndTime}:00.000-05:00`,
      );

      const instance = buildClassInstance({
        id: 'class-instance-for-slot',
        class_template_id: 'tmpl-1',
        start_time: slotStartTime,
        end_time: slotEndTime,
        start_date: slotDate,
        end_date: slotEndDate,
        is_deleted: false,
      });

      const dto = buildCreateBookingDto({
        class_id: instance.id,
        date: slotDate,
        instance: true,
      });

      const user = buildUserWithSubscription({
        id: 'user-1',
        subscription: buildSubscription() as any,
      });

      const createdBooking: any = {
        ...buildFullBooking({
          id: 'booking-slot-1',
          class_id: instance.id,
          studio_id: dto.studio_id,
          user_id: 'user-1',
          date: slotDate,
          credit_history_id: 'credit-history-1',
          is_waitlist: false,
          class: {
            id: instance.id,
            start_date: slotDate,
            end_date: slotEndDate,
            start_time: slotStartTime,
            end_time: slotEndTime,
          },
          studio: { timezone },
        }),
        user,
      };

      bookingHelperService.isClassAfterSubscriptionEndDate.mockResolvedValue(
        false,
      );
      prismaService.classInstance.findUnique.mockResolvedValue(instance);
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

      await service.create('user-1', dto);

      // Verify the instance carrying the right start_date/time was looked up,
      // and that the booking row persisted references that instance + date.
      expect(prismaService.classInstance.findUnique).toHaveBeenCalledWith({
        where: { id: instance.id },
      });
      expect(prismaService.booking.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            class_id: instance.id,
            date: slotDate,
            studio_id: dto.studio_id,
            user_id: 'user-1',
          }),
        }),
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

  describe('bulkCreate', () => {
    beforeEach(() => {
      prismaService.subscription.findFirst.mockResolvedValue(
        buildSubscription() as any,
      );
    });

    it('returns success for each booking when all succeed', async () => {
      const dto1 = buildCreateBookingDto({ class_id: 'class-1' });
      const dto2 = buildCreateBookingDto({ class_id: 'class-2' });
      const booking1 = buildBooking({ id: 'b-1', class_id: 'ci-1' });
      const booking2 = buildBooking({ id: 'b-2', class_id: 'ci-2' });

      const createSpy = jest
        .spyOn(service, 'create')
        .mockResolvedValueOnce(booking1 as any)
        .mockResolvedValueOnce(booking2 as any);

      const results = await service.bulkCreate('user-1', [dto1, dto2]);

      expect(results).toHaveLength(2);
      expect(results[0]).toEqual({
        class_id: 'ci-1',
        success: true,
        booking: booking1,
      });
      expect(results[1]).toEqual({
        class_id: 'ci-2',
        success: true,
        booking: booking2,
      });
      expect(createSpy).toHaveBeenCalledTimes(2);
    });

    it('returns failure with HttpException message for known errors', async () => {
      const dto1 = buildCreateBookingDto({ class_id: 'class-1' });
      const dto2 = buildCreateBookingDto({ class_id: 'class-2' });
      const booking2 = buildBooking({ id: 'b-2', class_id: 'ci-2' });

      jest
        .spyOn(service, 'create')
        .mockRejectedValueOnce(
          new HttpException('Class no longer has any open slots', 417),
        )
        .mockResolvedValueOnce(booking2 as any);

      const results = await service.bulkCreate('user-1', [dto1, dto2]);

      expect(results).toHaveLength(2);
      expect(results[0]).toEqual({
        class_id: 'class-1',
        success: false,
        error: 'Class no longer has any open slots',
      });
      expect(results[1]).toEqual({
        class_id: 'ci-2',
        success: true,
        booking: booking2,
      });
    });

    it('returns generic message for non-HttpException errors', async () => {
      const dto1 = buildCreateBookingDto({ class_id: 'class-1' });

      jest
        .spyOn(service, 'create')
        .mockRejectedValueOnce(new Error('Internal DB error'));

      const results = await service.bulkCreate('user-1', [dto1]);

      expect(results[0]).toEqual({
        class_id: 'class-1',
        success: false,
        error: 'Failed to create booking',
      });
    });

    it('rejects bookings during pause period without calling create', async () => {
      prismaService.subscription.findFirst.mockResolvedValue(
        buildSubscription({
          pause_date: new Date('2030-01-01T00:00:00.000Z'),
          resume_date: new Date('2030-02-01T00:00:00.000Z'),
        }) as any,
      );

      const dto = buildCreateBookingDto({
        class_id: 'class-1',
        date: new Date('2030-01-15T10:00:00.000Z'),
      });

      const createSpy = jest.spyOn(service, 'create');

      const results = await service.bulkCreate('user-1', [dto]);

      expect(results[0]).toEqual({
        class_id: 'class-1',
        success: false,
        error: 'Booking during pause period is not allowed',
      });
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('returns empty array when given no bookings', async () => {
      const results = await service.bulkCreate('user-1', []);

      expect(results).toEqual([]);
    });

    it('propagates subscription-ended error from create as failure', async () => {
      const dto = buildCreateBookingDto({ class_id: 'class-1' });

      jest
        .spyOn(service, 'create')
        .mockRejectedValueOnce(
          new HttpException(
            'Booking outside subscription period is not allowed',
            HttpStatus.FORBIDDEN,
          ),
        );

      const results = await service.bulkCreate('user-1', [dto]);

      expect(results[0]).toEqual({
        class_id: 'class-1',
        success: false,
        error: 'Booking outside subscription period is not allowed',
      });
    });

    it('propagates subscription-canceled error from create as failure', async () => {
      const dto = buildCreateBookingDto({ class_id: 'class-1' });

      jest
        .spyOn(service, 'create')
        .mockRejectedValueOnce(
          new HttpException(
            'Your subscription is canceled',
            HttpStatus.FORBIDDEN,
          ),
        );

      const results = await service.bulkCreate('user-1', [dto]);

      expect(results[0]).toEqual({
        class_id: 'class-1',
        success: false,
        error: 'Your subscription is canceled',
      });
    });

    it('handles mixed successes and failures across multiple bookings', async () => {
      const dto1 = buildCreateBookingDto({
        class_id: 'class-1',
        date: new Date('2030-01-15T10:00:00.000Z'),
      });
      const dto2 = buildCreateBookingDto({
        class_id: 'class-2',
        date: new Date('2030-03-01T10:00:00.000Z'),
      });
      const dto3 = buildCreateBookingDto({
        class_id: 'class-3',
        date: new Date('2030-03-02T10:00:00.000Z'),
      });

      const booking2 = buildBooking({ id: 'b-2', class_id: 'ci-2' });

      prismaService.subscription.findFirst.mockResolvedValue(
        buildSubscription({
          pause_date: new Date('2030-01-01T00:00:00.000Z'),
          resume_date: new Date('2030-02-01T00:00:00.000Z'),
        }) as any,
      );

      jest
        .spyOn(service, 'create')
        .mockResolvedValueOnce(booking2 as any)
        .mockRejectedValueOnce(new Error('Unexpected'));

      const results = await service.bulkCreate('user-1', [dto1, dto2, dto3]);

      expect(results).toHaveLength(3);
      expect(results[0].success).toBe(false);
      expect(results[0].error).toBe(
        'Booking during pause period is not allowed',
      );
      expect(results[1].success).toBe(true);
      expect(results[1].class_id).toBe('ci-2');
      expect(results[2].success).toBe(false);
      expect(results[2].error).toBe('Failed to create booking');
    });
  });
});

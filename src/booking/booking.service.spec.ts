import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@pronto-pilates/pronto-database';
import { DeepMockProxy, mockDeep } from 'jest-mock-extended';
import { ActivityModule } from 'src/activity/activity.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { NewCreditHistoryRepository } from 'src/credit-history/credit-history-new.repository';
import { CreditHistoryModule } from 'src/credit-history/credit-history.module';
import { InvoiceModule } from 'src/invoice/invoice.module';
import { PrismaModule } from 'src/prisma/prisma.module';
import { PrismaService } from 'src/prisma/prisma.service';
import { SchedulerModule } from 'src/scheduler/scheduler.module';
import { SchedulerService } from 'src/scheduler/scheduler.service';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { AnalyticsService } from 'src/segment/analytics.service';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { mockActivity } from 'test/mocks/activity';
import {
  mockBooking,
  mockFullBooking,
  mockNewBooking,
} from 'test/mocks/booking';
import { mockDeletedInstance, mockInstance } from 'test/mocks/class-instance';
import { mockCreditStatus, mockCreditTransaction } from 'test/mocks/credits';
import { mockScheduledJob } from 'test/mocks/scheduled-job';
import { mockUserWithSubscription } from 'test/mocks/user';
import { BookingHelperService } from './booking-helper.service';
import { BookingService } from './booking.service';
import { WaitlistService } from './waitlist.service';

describe('BookingService', () => {
  let service: BookingService;
  let prisma: DeepMockProxy<PrismaClient>;
  let socketLabs: SocketlabsService;
  let scheduler: SchedulerService;
  let analyticsService: AnalyticsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [
        PrismaModule,
        CreditHistoryModule,
        ChargebeeModule,
        SocketlabsModule,
        ActivityModule,
        AnalyticsModule,
        InvoiceModule,
        ConfigModule,
        SchedulerModule,
      ],
      providers: [
        BookingService,
        PrismaService,
        WaitlistService,
        BookingHelperService,
        {
          provide: CREDIT_HISTORY_REPOSITORY,
          useClass: NewCreditHistoryRepository,
        },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(mockDeep<PrismaClient>())
      .compile();

    service = module.get<BookingService>(BookingService);
    prisma = module.get<DeepMockProxy<PrismaClient>>(PrismaService);
    socketLabs = module.get<SocketlabsService>(SocketlabsService);
    scheduler = module.get<SchedulerService>(SchedulerService);
    analyticsService = module.get<AnalyticsService>(AnalyticsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should throw if unable to determine class template', async () => {
      await expect(async () => {
        await service.create(mockNewBooking.user_id, {
          ...mockNewBooking,
          instance: false,
        });
      }).rejects.toThrow('No Class Template found. Cannot create booking');
    });

    it('should throw if class instance is deleted', async () => {
      prisma.classInstance.findUnique.mockResolvedValueOnce(
        mockDeletedInstance,
      );

      await expect(async () => {
        await service.create(mockNewBooking.user_id, mockNewBooking);
      }).rejects.toThrow('This class has been deleted!');
    });

    it('should throw if class already booked', async () => {
      prisma.classInstance.findUnique.mockResolvedValueOnce(mockInstance);
      prisma.booking.findFirst.mockResolvedValueOnce(mockBooking);

      await expect(async () => {
        await service.create(mockNewBooking.user_id, mockNewBooking);
      }).rejects.toThrow('You are already booked into this class!');
    });

    it('should throw if class is fully booked', async () => {
      prisma.classInstance.findUnique.mockResolvedValueOnce(mockInstance);
      prisma.$queryRaw.mockResolvedValueOnce([
        {
          booked_slots: 1,
          class_size: 1,
        },
      ]);

      await expect(async () => {
        await service.create(mockNewBooking.user_id, mockNewBooking);
      }).rejects.toThrow('Class no longer has any open slots');
    });

    it('should throw if user has insufficient credits', async () => {
      prisma.classInstance.findUnique.mockResolvedValueOnce(mockInstance);
      prisma.$queryRaw.mockResolvedValueOnce([]);
      prisma.user.findUnique.mockResolvedValueOnce(mockUserWithSubscription);
      prisma.$queryRaw.mockResolvedValueOnce([
        { ...mockCreditStatus, remaining_credits: 0 },
      ]);

      await expect(async () => {
        await service.create(mockNewBooking.user_id, mockNewBooking);
      }).rejects.toThrow('Insufficient credits!');
    });

    it('should return a created booking', async () => {
      prisma.classInstance.findUnique.mockResolvedValueOnce(mockInstance);
      prisma.$queryRaw.mockResolvedValueOnce([]);
      prisma.user.findUnique.mockResolvedValueOnce(mockUserWithSubscription);
      prisma.$queryRaw.mockResolvedValue([mockCreditStatus]);
      prisma.creditHistory.create.mockResolvedValueOnce(mockCreditTransaction);
      prisma.booking.create.mockResolvedValueOnce(mockFullBooking);
      prisma.activity.create.mockResolvedValueOnce(mockActivity);
      socketLabs.sendEmail = jest.fn().mockResolvedValueOnce({});
      analyticsService.track = jest.fn().mockResolvedValueOnce({});
      scheduler.createOrUpdateSchedule = jest
        .fn()
        .mockResolvedValueOnce(mockScheduledJob);

      await expect(
        service.create(mockNewBooking.user_id, mockNewBooking),
      ).resolves.toEqual(mockFullBooking);
    });
  });
});

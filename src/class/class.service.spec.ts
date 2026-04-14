import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { DeepMockProxy } from 'jest-mock-extended';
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

    it('returns bookable class when all checks pass', async () => {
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

    it('excludes past class from results', async () => {
      setupDefaults();

      const result = await service.enrichWithAvailability(
        [buildClassEntry({ start_date: new Date('2029-12-31T00:00:00.000Z') })],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('excludes class during subscription pause from results', async () => {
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

    it('excludes class when subscription is canceled', async () => {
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

    it('excludes class when non-renewing and class is after end date', async () => {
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

    it('returns bookable class for non-renewing when class is before end date', async () => {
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

    it('excludes class when subscription has pending changes', async () => {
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

    it('excludes class when user has outstanding payments', async () => {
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

    it('keeps already-booked class in results even though unbookable', async () => {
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

    it('excludes class when class and waitlist are full', async () => {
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

    it('returns bookable class when class is full but waitlist has space', async () => {
      setupDefaults();

      const result = await service.enrichWithAvailability(
        [
          buildClassEntry({
            is_class_full: true,
            is_waitlist_full: false,
          }),
        ],
        'user-1',
      );

      expect(result).toHaveLength(1);
      expect(result[0].bookable).toBe(true);
      expect(result[0].unbookable_reason).toBeNull();
    });

    it('does not flag is_already_booked for template-only classes without instance', async () => {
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

    it('scopes booking query to candidate class instance IDs', async () => {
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

    it('returns empty array when subscription is null', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(null);
      prismaService.booking.findMany.mockResolvedValue([]);
      prismaService.invoice.count.mockResolvedValue(0);

      const result = await service.enrichWithAvailability(
        [buildClassEntry()],
        'user-1',
      );

      expect(result).toHaveLength(0);
    });

    it('excludes class when SCHEDULED_CANCEL and class is after end date', async () => {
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

    it('treats NON_RENEWING with null end_date as bookable', async () => {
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

    it('skips booking query when no candidate class instance IDs', async () => {
      setupDefaults();

      await service.enrichWithAvailability(
        [buildClassEntry({ class_instance_id: null })],
        'user-1',
      );

      expect(prismaService.booking.findMany).not.toHaveBeenCalled();
    });

    it('filters mixed list to only bookable and already-booked classes', async () => {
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
});

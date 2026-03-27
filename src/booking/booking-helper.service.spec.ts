import { Test, TestingModule } from '@nestjs/testing';
import { CreditType } from '@prisma/client';
import { endOfDay, startOfDay } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { CreditRepository } from 'src/credit-history/interfaces/credit-history.interface';
import { InvoiceService } from 'src/invoice/invoice.service';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { buildCreditStatus, buildSubscription } from 'test/factories';
import { freezeTime } from 'test/utils/freeze-time';
import {
  mockCreditHistoryRepository,
  mockInvoiceService,
  mockSubscriptionRepository,
} from 'test/utils/mock-providers';
import { BookingHelperService } from './booking-helper.service';

describe('BookingHelperService', () => {
  let service: BookingHelperService;
  let creditRepository: jest.Mocked<CreditRepository>;
  let subscriptionRepository: jest.Mocked<SubscriptionRepositoryInterface>;
  let invoiceService: jest.Mocked<InvoiceService>;

  freezeTime();

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingHelperService,
        mockCreditHistoryRepository(),
        mockSubscriptionRepository(),
        mockInvoiceService(),
      ],
    }).compile();

    service = module.get(BookingHelperService);
    creditRepository = module.get(CREDIT_HISTORY_REPOSITORY);
    subscriptionRepository = module.get(SUBSCRIPTION_REPOSITORY_INTERFACE);
    invoiceService = module.get(InvoiceService);
  });

  describe('isCreditAvailable', () => {
    it('returns false when class date is null', async () => {
      await expect(
        service.isCreditAvailable('user-1', CreditType.REGULAR, null),
      ).resolves.toBe(false);
      expect(creditRepository.creditStatus).not.toHaveBeenCalled();
    });

    it('returns true for REGULAR credit in current period with available balance', async () => {
      creditRepository.creditStatus.mockResolvedValue(
        buildCreditStatus({
          start_date: new Date('2030-01-01T00:00:00.000Z'),
          end_date: new Date('2030-01-31T23:59:59.999Z'),
          remaining_credits: 2,
        }),
      );

      const result = await service.isCreditAvailable(
        'user-1',
        CreditType.REGULAR,
        new Date('2030-01-15T10:00:00.000Z'),
      );

      expect(result).toBe(true);
      expect(creditRepository.creditStatus).toHaveBeenCalledWith(
        'user-1',
        'current',
      );
    });

    it('returns true for REGULAR credit in next period when class is after current period', async () => {
      creditRepository.creditStatus
        .mockResolvedValueOnce(
          buildCreditStatus({
            start_date: new Date('2030-01-01T00:00:00.000Z'),
            end_date: new Date('2030-01-31T23:59:59.999Z'),
            remaining_credits: 0,
          }),
        )
        .mockResolvedValueOnce(
          buildCreditStatus({
            start_date: new Date('2030-02-01T00:00:00.000Z'),
            end_date: new Date('2030-02-28T23:59:59.999Z'),
            remaining_credits: 3,
          }),
        );

      const result = await service.isCreditAvailable(
        'user-1',
        CreditType.REGULAR,
        new Date('2030-02-10T10:00:00.000Z'),
      );

      expect(result).toBe(true);
      expect(creditRepository.creditStatus).toHaveBeenNthCalledWith(
        2,
        'user-1',
        'next',
      );
    });

    it('returns false when REGULAR remaining credits are zero', async () => {
      creditRepository.creditStatus.mockResolvedValue(
        buildCreditStatus({
          start_date: new Date('2030-01-01T00:00:00.000Z'),
          end_date: new Date('2030-01-31T23:59:59.999Z'),
          remaining_credits: 0,
        }),
      );

      await expect(
        service.isCreditAvailable(
          'user-1',
          CreditType.REGULAR,
          new Date('2030-01-15T10:00:00.000Z'),
        ),
      ).resolves.toBe(false);
    });

    it('returns true/false for NONEXPIRING credits based on balance', async () => {
      creditRepository.nonExpiringCreditStatus
        .mockResolvedValueOnce({
          allotted_credits: 5,
          used_credits: 4,
          remaining_credits: 1,
        })
        .mockResolvedValueOnce({
          allotted_credits: 5,
          used_credits: 5,
          remaining_credits: 0,
        });

      await expect(
        service.isCreditAvailable(
          'user-1',
          CreditType.NONEXPIRING,
          new Date('2030-01-15T10:00:00.000Z'),
        ),
      ).resolves.toBe(true);

      await expect(
        service.isCreditAvailable(
          'user-1',
          CreditType.NONEXPIRING,
          new Date('2030-01-15T10:00:00.000Z'),
        ),
      ).resolves.toBe(false);
    });
  });

  describe('isClassAfterSubscriptionEndDate', () => {
    it('returns true when subscription is canceled', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({ status: SubscriptionStatus.CANCELED }),
      );

      await expect(
        service.isClassAfterSubscriptionEndDate(
          'user-1',
          new Date('2030-01-15T10:00:00.000Z'),
        ),
      ).resolves.toBe(true);
    });

    it('returns true for non-renewing subscription when class is after end date', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({
          status: SubscriptionStatus.NON_RENEWING,
          end_date: new Date('2030-01-01T00:00:00.000Z'),
        }),
      );

      await expect(
        service.isClassAfterSubscriptionEndDate(
          'user-1',
          new Date('2030-01-02T00:00:00.000Z'),
        ),
      ).resolves.toBe(true);
    });

    it('returns false for active subscriptions', async () => {
      subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
        buildSubscription({ status: SubscriptionStatus.ACTIVE }),
      );

      await expect(
        service.isClassAfterSubscriptionEndDate(
          'user-1',
          new Date('2030-01-15T10:00:00.000Z'),
        ),
      ).resolves.toBe(false);
    });
  });

  describe('getAdjustedDateRange', () => {
    it('returns start and end of day without timezone conversion', () => {
      const startInput = new Date('2030-05-10T12:30:00.000Z');
      const endInput = new Date('2030-05-12T03:00:00.000Z');

      const { dayStart, dayEnd } = service.getAdjustedDateRange(
        startInput,
        endInput,
      );

      expect(dayStart.toISOString()).toBe(startOfDay(startInput).toISOString());
      expect(dayEnd.toISOString()).toBe(endOfDay(endInput).toISOString());
    });

    it('returns timezone-adjusted UTC range when timezone is provided', () => {
      const timezone = 'Australia/Sydney';
      const startInput = new Date('2030-05-10T12:30:00.000Z');
      const endInput = new Date('2030-05-12T03:00:00.000Z');

      const { dayStart, dayEnd } = service.getAdjustedDateRange(
        startInput,
        endInput,
        {
          timezone,
        },
      );

      const expectedStart = fromZonedTime(
        startOfDay(toZonedTime(startInput, timezone)),
        timezone,
      );
      const expectedEnd = fromZonedTime(
        endOfDay(toZonedTime(endInput, timezone)),
        timezone,
      );

      expect(dayStart.toISOString()).toBe(expectedStart.toISOString());
      expect(dayEnd.toISOString()).toBe(expectedEnd.toISOString());
    });

    it('uses start of end day when includeFullEndDay is false', () => {
      const endInput = new Date('2030-05-12T03:00:00.000Z');

      const { dayEnd } = service.getAdjustedDateRange(
        new Date('2030-05-10T12:30:00.000Z'),
        endInput,
        { includeFullEndDay: false },
      );

      expect(dayEnd.toISOString()).toBe(startOfDay(endInput).toISOString());
    });
  });

  describe('canUserBookClass', () => {
    it('throws when subscription is canceled', async () => {
      await expect(
        service.canUserBookClass(
          'user-1',
          buildSubscription({ status: SubscriptionStatus.CANCELED }),
        ),
      ).rejects.toThrow('User subscription is not active!');
      expect(invoiceService.findAllPendingTransactions).not.toHaveBeenCalled();
    });

    it('throws when subscription has scheduled changes', async () => {
      await expect(
        service.canUserBookClass('user-1', {
          ...buildSubscription({ status: SubscriptionStatus.ACTIVE }),
          scheduled_changes: [{ id: 'scheduled-change-1' }],
        }),
      ).rejects.toThrow('User has pending scheduled changes!');
      expect(invoiceService.findAllPendingTransactions).not.toHaveBeenCalled();
    });

    it('throws when user has pending invoices', async () => {
      invoiceService.findAllPendingTransactions.mockResolvedValue([
        { id: 'invoice-1' } as any,
      ]);

      await expect(
        service.canUserBookClass('user-1', {
          ...buildSubscription({ status: SubscriptionStatus.ACTIVE }),
          scheduled_changes: [],
        }),
      ).rejects.toThrow('User has outstanding payments!');
    });

    it('returns true when all booking checks pass', async () => {
      invoiceService.findAllPendingTransactions.mockResolvedValue([]);

      await expect(
        service.canUserBookClass('user-1', {
          ...buildSubscription({ status: SubscriptionStatus.ACTIVE }),
          scheduled_changes: [],
        }),
      ).resolves.toBe(true);
      expect(invoiceService.findAllPendingTransactions).toHaveBeenCalledWith(
        'user-1',
      );
    });
  });
});

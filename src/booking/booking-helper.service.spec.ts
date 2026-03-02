import { Test, TestingModule } from '@nestjs/testing';
import { BookingHelperService } from './booking-helper.service';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from 'src/subscriptions/repository/subscription.repository.interface';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { HttpException, HttpStatus } from '@nestjs/common';

describe('BookingHelperService', () => {
  let service: BookingHelperService;

  const mockSubscriptionRepository = {
    getSubscriptionByUserId: jest.fn(),
  };

  const mockCreditRepository = {
    creditStatus: jest.fn(),
    nonExpiringCreditStatus: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BookingHelperService,
        {
          provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
          useValue: mockSubscriptionRepository,
        },
        {
          provide: CREDIT_HISTORY_REPOSITORY,
          useValue: mockCreditRepository,
        },
      ],
    }).compile();

    service = module.get<BookingHelperService>(BookingHelperService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('canBookPastClass', () => {
    it('should return true if subscription is active, no scheduled changes, and no pending invoices', () => {
      const subscription = { status: SubscriptionStatus.ACTIVE, scheduled_changes: [] };
      const pendingInvoices = [];
      expect(service.canBookPastClass(subscription, pendingInvoices)).toBe(true);
    });

    it('should return true if subscription is scheduled_cancel, no scheduled changes, and no pending invoices', () => {
      const subscription = { status: SubscriptionStatus.SCHEDULED_CANCEL, scheduled_changes: [] };
      const pendingInvoices = [];
      expect(service.canBookPastClass(subscription, pendingInvoices)).toBe(true);
    });

    it('should throw exception if subscription is not active or scheduled_cancel', () => {
      const subscription = { status: SubscriptionStatus.PAUSED, scheduled_changes: [] };
      const pendingInvoices = [];
      expect(() => service.canBookPastClass(subscription, pendingInvoices)).toThrow(
        new HttpException('User subscription is not active!', HttpStatus.UNPROCESSABLE_ENTITY),
      );
    });

    it('should throw exception if there are pending scheduled changes', () => {
      const subscription = { status: SubscriptionStatus.ACTIVE, scheduled_changes: [{ id: '1' }] };
      const pendingInvoices = [];
      expect(() => service.canBookPastClass(subscription, pendingInvoices)).toThrow(
        new HttpException('User has pending scheduled changes!', HttpStatus.UNPROCESSABLE_ENTITY),
      );
    });

    it('should throw exception if there are outstanding payments', () => {
      const subscription = { status: SubscriptionStatus.ACTIVE, scheduled_changes: [] };
      const pendingInvoices = [{ id: '1' }];
      expect(() => service.canBookPastClass(subscription, pendingInvoices)).toThrow(
        new HttpException('User has outstanding payments!', HttpStatus.UNPROCESSABLE_ENTITY),
      );
    });
  });

  describe('isCreditAvailable', () => {
    it('should return false if class date is outside of credit validity', async () => {
      const userId = 'user-1';
      const classDate = new Date('2023-01-15T10:00:00Z');
      const creditType = 'REGULAR';

      // Mock credit status to be before the class date
      mockCreditRepository.creditStatus.mockResolvedValue({
        start_date: '2022-12-01T00:00:00Z',
        end_date: '2022-12-31T23:59:59Z',
        remaining_credits: 5,
      });

      // Also mock 'next' call just in case logic falls through, though unexpected for this specific test case if logic is correct
      mockCreditRepository.creditStatus.mockResolvedValueOnce({
        start_date: '2022-12-01T00:00:00Z',
        end_date: '2022-12-31T23:59:59Z',
        remaining_credits: 5,
      }).mockResolvedValueOnce({
          start_date: '2023-02-01T00:00:00Z',
          end_date: '2023-02-28T23:59:59Z',
          remaining_credits: 5,
      });


      const result = await service.isCreditAvailable(userId, creditType, classDate);
      expect(result).toBe(false);
    });
  });

  describe('isClassAfterSubscriptionEndDate', () => {
    it('should return false if subscription end date is after class date (valid booking)', async () => {
      const userId = 'user-1';
      const classDate = new Date('2023-01-15T10:00:00Z');
      
      const mockSubscription = {
        status: SubscriptionStatus.SCHEDULED_CANCEL,
        end_date: '2023-01-20T23:59:59Z', // Ends AFTER class date
      };

      mockSubscriptionRepository.getSubscriptionByUserId.mockResolvedValue(mockSubscription);

      const result = await service.isClassAfterSubscriptionEndDate(userId, classDate);
      expect(result).toBe(false);
    });
  });
});

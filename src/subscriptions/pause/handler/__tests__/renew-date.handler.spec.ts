import { Test, TestingModule } from '@nestjs/testing';
import { Result } from 'chargebee-typescript/lib/result';
import { formatISO, addDays } from 'date-fns';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { RenewalDateHandler, PrevContext } from '../renewal-date.handler';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseContext } from '../context/pause-context';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { mockChargebeeService } from './__mocks__/chargebee.service.mock';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import 'src/subscriptions/pause/handler/__tests__/__mocks__/exp-backoff.mock';

class TestableRenewalDateHandler extends RenewalDateHandler {
  public execute(context: PauseContext) {
    return super.execute(context);
  }

  public rollback(context: PrevContext) {
    return super.rollback(context);
  }
}

describe('RenewalDateHandler', () => {
  let handler: TestableRenewalDateHandler;
  let chargebeeService: jest.Mocked<ChargebeeService>;

  const mockSubscription: Partial<ChargebeeSubscription> = {
    id: 'test-subscription-id',
    next_billing_at: Math.floor(new Date('2024-01-01').getTime() / 1000),
  };

  const mockContext: PauseContext = {
    pauseInfo: {
      pause_date: formatISO(new Date('2024-01-01')),
      resume_date: formatISO(new Date('2024-01-15')),
      pause_type: PauseType.INSTANT,
    },
    chargebeeSubscription: mockSubscription as ChargebeeSubscription,
    subscriptionDetails: {
      studio: {
        timezone: 'Australia/Perth',
      },
    },
  } as PauseContext;

  beforeEach(async () => {
    // Clear all mocks before each test
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableRenewalDateHandler,
        {
          provide: ChargebeeService,
          useValue: {
            ...mockChargebeeService,
            updateNextBillingDate: jest.fn(),
          },
        },
      ],
    }).compile();

    handler = module.get<TestableRenewalDateHandler>(
      TestableRenewalDateHandler,
    );
    chargebeeService =
      module.get<jest.Mocked<ChargebeeService>>(ChargebeeService);
  });

  describe('execute', () => {
    it('should update next billing date successfully', async () => {
      const mockUpdatedSubscription = {
        ...mockSubscription,
        next_billing_at: Math.floor(new Date('2024-01-15').getTime() / 1000),
      };

      chargebeeService.updateNextBillingDate.mockResolvedValueOnce({
        subscription: mockUpdatedSubscription,
      } as Result);

      const result = await handler.execute(mockContext);

      expect(chargebeeService.updateNextBillingDate).toHaveBeenCalledWith(
        mockSubscription.id,
        expect.any(Number),
      );

      expect(result.chargebeeSubscription).toEqual(mockUpdatedSubscription);
    });

    it('should handle errors from Chargebee service', async () => {
      // Mock the exponentialBackoff function to propagate the error
      const chargebeeError = new Error(
        'Failed to update next billing date in chargebee.',
      );
      chargebeeService.updateNextBillingDate.mockRejectedValueOnce(
        chargebeeError,
      );

      try {
        await handler.execute(mockContext);
        fail('Should have thrown an error');
      } catch (error) {
        expect(error.message).toEqual(
          'Failed to update next billing date in chargebee.',
        );
      }

      expect(chargebeeService.updateNextBillingDate).toHaveBeenCalledWith(
        mockSubscription.id,
        expect.any(Number),
      );
    });
  });

  describe('calculateNextBillingDate', () => {
    it('should calculate correct next billing date based on pause duration', async () => {
      const pauseInfo: PauseSubscriptionDto = {
        pause_date: formatISO(new Date('2024-01-01')),
        resume_date: formatISO(new Date('2024-01-15')),
        pause_type: PauseType.INSTANT,
      };

      const cbSubscription = {
        next_billing_at: Math.floor(new Date('2024-02-01').getTime() / 1000),
      } as ChargebeeSubscription;

      const timezone = 'Australia/Perth';

      const result = await handler['calculateNextBillingDate'](
        pauseInfo,
        cbSubscription,
        timezone,
      );

      const totalPauseDays = 14;
      const currentRenewalDate = new Date(
        cbSubscription.next_billing_at * 1000,
      );
      const expectedDate = addDays(currentRenewalDate, totalPauseDays);

      expect(result).toBe(Math.floor(expectedDate.getTime() / 1000));
    });
  });

  describe('rollback', () => {
    it('should restore previous Chargebee state', async () => {
      const prevContext: PrevContext = {
        prevChargebeeState: {
          id: 'test-subscription-id',
          next_billing_at: 1704067200,
        } as ChargebeeSubscription,
      };

      // Setup mock to resolve successfully for this specific test
      chargebeeService.updateNextBillingDate.mockResolvedValueOnce({
        subscription: prevContext.prevChargebeeState,
      } as Result);

      await handler.rollback(prevContext);

      expect(chargebeeService.updateNextBillingDate).toHaveBeenCalledWith(
        prevContext.prevChargebeeState.id,
        prevContext.prevChargebeeState.next_billing_at,
      );
    });

    it('should handle rollback errors', async () => {
      const prevContext: PrevContext = {
        prevChargebeeState: {
          id: 'test-subscription-id',
          next_billing_at: 1704067200,
        } as ChargebeeSubscription,
      };

      chargebeeService.updateNextBillingDate.mockRejectedValueOnce(
        new Error('Rollback error'),
      );

      await expect(handler.rollback(prevContext)).rejects.toThrow(
        'Rollback error',
      );
    });
  });

  describe('cloneContext', () => {
    it('should clone the context', () => {
      const prevContext = handler.cloneContext(mockContext);

      expect(prevContext.prevChargebeeState).toEqual(
        mockContext.chargebeeSubscription,
      );
    });
  });
});

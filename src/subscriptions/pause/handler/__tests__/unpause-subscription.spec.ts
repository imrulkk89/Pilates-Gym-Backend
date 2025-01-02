import { Test, TestingModule } from '@nestjs/testing';
import { HttpException, HttpStatus } from '@nestjs/common';
import { formatISO } from 'date-fns';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import {
  UnpauseSubscriptionHandler,
  PrevContext,
} from '../unpause-subscription.handler';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseContext } from '../context/pause-context';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { exponentialBackoff } from 'src/helpers/exp-backoff';

jest.mock('src/helpers/exp-backoff', () => ({
  exponentialBackoff: jest.fn(),
}));

class TestableUnpauseSubscriptionHandler extends UnpauseSubscriptionHandler {
  public execute(context: PauseContext) {
    return super.execute(context);
  }

  public rollback(context: PrevContext) {
    return super.rollback(context);
  }

  public unpauseSubscription(context: PauseContext) {
    return super.unpauseSubscription(context);
  }

  public resumeSubscription(chargebeeId: string) {
    return super.resumeSubscription(chargebeeId);
  }

  public removeScheduledPause(chargebeeId: string) {
    return super.removeScheduledPause(chargebeeId);
  }
}

describe('UnpauseSubscriptionHandler', () => {
  let handler: TestableUnpauseSubscriptionHandler;
  let chargebeeService: jest.Mocked<ChargebeeService>;

  const mockSubscription: Partial<ChargebeeSubscription> = {
    id: 'test-subscription-id',
    status: 'paused',
  };

  const mockContext: PauseContext = {
    pauseInfo: {
      pause_date: formatISO(new Date('2024-01-01')),
      resume_date: formatISO(new Date('2024-01-15')),
      pause_type: PauseType.INSTANT,
    },
    subscriptionDetails: {
      chargebee_id: 'test-subscription-id',
      studio: {
        timezone: 'Australia/Perth',
      },
    },
    chargebeeSubscription: mockSubscription as ChargebeeSubscription,
  } as PauseContext;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableUnpauseSubscriptionHandler,
        {
          provide: ChargebeeService,
          useValue: {
            reactivatePausedSubs: jest.fn(),
            removeScheduledPause: jest.fn(),
          },
        },
      ],
    }).compile();

    handler = module.get<TestableUnpauseSubscriptionHandler>(
      TestableUnpauseSubscriptionHandler,
    );
    chargebeeService =
      module.get<jest.Mocked<ChargebeeService>>(ChargebeeService);
  });

  describe('execute', () => {
    it('should execute unpause subscription successfully for INSTANT pause', async () => {
      const updatedSubscription = { ...mockSubscription, status: 'active' };
      (exponentialBackoff as jest.Mock).mockImplementationOnce(async (fn) => {
        return await fn();
      });
      chargebeeService.reactivatePausedSubs.mockResolvedValueOnce(
        updatedSubscription as ChargebeeSubscription,
      );

      const result = await handler.execute(mockContext);

      expect(chargebeeService.reactivatePausedSubs).toHaveBeenCalledWith(
        'test-subscription-id',
        { headers: { 'chargebee-event-webhook': 'all-disabled' } },
      );
      expect(result.chargebeeSubscription).toEqual(updatedSubscription);
    });

    it('should execute unpause subscription successfully for SCHEDULED pause', async () => {
      const scheduledContext = {
        ...mockContext,
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-15')),
          pause_type: PauseType.SCHEDULED,
        },
      };
      const updatedSubscription = { ...mockSubscription, status: 'active' };

      (exponentialBackoff as jest.Mock).mockImplementationOnce(async (fn) => {
        return await fn();
      });

      chargebeeService.removeScheduledPause.mockResolvedValueOnce(
        updatedSubscription as ChargebeeSubscription,
      );

      chargebeeService.removeScheduledPause.mockResolvedValueOnce(
        updatedSubscription as ChargebeeSubscription,
      );

      const result = await handler.execute(scheduledContext);

      expect(chargebeeService.removeScheduledPause).toHaveBeenCalledWith(
        'test-subscription-id',
      );
      expect(result.chargebeeSubscription).toEqual(updatedSubscription);
    });

    it('should throw HttpException for invalid pause type', async () => {
      const invalidContext = {
        ...mockContext,
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-15')),
          pause_type: 'INVALID' as PauseType,
        },
      };

      await expect(handler.execute(invalidContext)).rejects.toThrow(
        new HttpException('Pause Type did not match', HttpStatus.BAD_REQUEST),
      );
    });
  });

  describe('unpauseSubscription', () => {
    describe('error scenarios', () => {
      it('should handle Chargebee API errors for INSTANT pause', async () => {
        (exponentialBackoff as jest.Mock).mockRejectedValueOnce(new Error());

        await expect(handler.unpauseSubscription(mockContext)).rejects.toThrow(
          'Chargebee API error. Failed to unpause subscription',
        );
      });

      it('should handle Chargebee API errors for SCHEDULED pause', async () => {
        const scheduledContext = {
          ...mockContext,
          pauseInfo: {
            pause_date: formatISO(new Date('2024-01-01')),
            resume_date: formatISO(new Date('2024-01-15')),
            pause_type: PauseType.SCHEDULED,
          },
        };

        const chargebeeError = new Error(
          'Chargebee API error. Failed to unpause subscription',
        );
        (exponentialBackoff as jest.Mock).mockRejectedValueOnce(new Error());

        chargebeeService.removeScheduledPause.mockRejectedValueOnce(
          chargebeeError,
        );

        await expect(
          handler.unpauseSubscription(scheduledContext),
        ).rejects.toThrow(
          'Chargebee API error. Failed to unpause subscription',
        );
      });

      it('should handle missing subscription details', async () => {
        const invalidContext = {
          ...mockContext,
          subscriptionDetails: null,
        };

        await expect(
          handler.unpauseSubscription(invalidContext),
        ).rejects.toThrow();
      });

      it('should handle missing Chargebee ID', async () => {
        const invalidContext = {
          ...mockContext,
          subscriptionDetails: {
            ...mockContext.subscriptionDetails,
            chargebee_id: null,
          },
        };

        await expect(
          handler.unpauseSubscription(invalidContext),
        ).rejects.toThrow('Invalid Chargebee ID');
      });
    });
  });

  describe('resumeSubscription', () => {
    it('should call Chargebee service with correct parameters', async () => {
      const updatedSubscription = { ...mockSubscription, status: 'active' };
      (exponentialBackoff as jest.Mock).mockResolvedValueOnce(
        updatedSubscription as ChargebeeSubscription,
      );

      const result = await handler.resumeSubscription('test-subscription-id');

      expect(exponentialBackoff).toHaveBeenCalledWith(expect.any(Function));
      expect(result).toEqual(updatedSubscription);
    });

    it('should handle Chargebee service errors', async () => {
      (exponentialBackoff as jest.Mock).mockRejectedValueOnce(new Error());

      await expect(
        handler.resumeSubscription('test-subscription-id'),
      ).rejects.toThrow();
    });
  });

  describe('removeScheduledPause', () => {
    it('should call Chargebee service with correct parameters', async () => {
      const updatedSubscription = { ...mockSubscription, status: 'active' };
      (exponentialBackoff as jest.Mock).mockResolvedValueOnce(
        updatedSubscription as ChargebeeSubscription,
      );

      const result = await handler.removeScheduledPause('test-subscription-id');

      expect(exponentialBackoff).toHaveBeenCalledWith(expect.any(Function));
      expect(result).toEqual(updatedSubscription);
    });

    it('should handle Chargebee service errors', async () => {
      (exponentialBackoff as jest.Mock).mockRejectedValueOnce(new Error());

      await expect(
        handler.removeScheduledPause('test-subscription-id'),
      ).rejects.toThrow();
    });
  });

  describe('cloneContext', () => {
    it('should create a correct clone of the context', () => {
      const result = handler.cloneContext(mockContext);

      expect(result).toEqual({
        prevChargebeeState: mockContext.chargebeeSubscription,
      });
    });
  });

  describe('rollback', () => {
    it('should log rollback context (temporary implementation)', async () => {
      const consoleSpy = jest.spyOn(console, 'log');
      const prevContext: PrevContext = {
        prevChargebeeState: mockSubscription as ChargebeeSubscription,
      };

      await handler.rollback(prevContext);

      expect(consoleSpy).toHaveBeenCalledWith(
        'method not implemented yet!',
        prevContext,
      );

      consoleSpy.mockRestore();
    });
  });
});

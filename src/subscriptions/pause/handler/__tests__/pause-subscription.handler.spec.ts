import { Test, TestingModule } from '@nestjs/testing';
import { HttpException, HttpStatus } from '@nestjs/common';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { formatISO } from 'date-fns';
import { PauseSubscriptionHandler } from '../../handler/pause-subscription.handler';
import { PauseContext } from '../../handler/context/pause-context';

class TestablePauseSubscriptionHandler extends PauseSubscriptionHandler {
  public execute(context: PauseContext) {
    return super.execute(context);
  }

  public rollback(context: any) {
    return super.rollback(context);
  }

  public pauseSubscription(context: PauseContext) {
    return super.pauseSubscription(context);
  }

  public activateInstantPause(context: PauseContext) {
    return super.activateInstantPause(context);
  }

  public activateScheduledPause(context: PauseContext) {
    return super.activateScheduledPause(context);
  }
}

describe('PauseSubscriptionHandler', () => {
  let handler: TestablePauseSubscriptionHandler;
  let chargebeeService: jest.Mocked<ChargebeeService>;

  const mockSubscription: Partial<ChargebeeSubscription> = {
    id: 'test-subscription-id',
    status: 'active',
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
        TestablePauseSubscriptionHandler,
        {
          provide: ChargebeeService,
          useValue: {
            pauseSubscriptionInstantly: jest.fn(),
            pauseSubscriptionSchedule: jest.fn(),
            reactivatePausedSubs: jest.fn(),
          },
        },
      ],
    }).compile();

    handler = module.get<TestablePauseSubscriptionHandler>(
      TestablePauseSubscriptionHandler,
    );
    chargebeeService =
      module.get<jest.Mocked<ChargebeeService>>(ChargebeeService);
  });

  describe('execute', () => {
    it('should call execute with the context', async () => {
      const updatedSubscription = { ...mockSubscription, status: 'paused' };

      chargebeeService.pauseSubscriptionInstantly.mockResolvedValue(
        updatedSubscription as ChargebeeSubscription,
      );

      chargebeeService.pauseSubscriptionSchedule.mockResolvedValue(
        updatedSubscription as ChargebeeSubscription,
      );

      const result = await handler.execute(mockContext);

      expect(result.chargebeeSubscription).toEqual(updatedSubscription);
    });
  });

  describe('pauseSubscription', () => {
    it('should handle INSTANT pause type', async () => {
      const updatedSubscription = { ...mockSubscription, status: 'paused' };
      const activateInstantPauseSpy = jest.spyOn(
        handler as TestablePauseSubscriptionHandler,
        'activateInstantPause',
      );
      activateInstantPauseSpy.mockResolvedValue(mockContext);

      const result = await handler.pauseSubscription(mockContext);

      expect(activateInstantPauseSpy).toHaveBeenCalledWith(mockContext);
      expect(result.chargebeeSubscription).toEqual(updatedSubscription);
    });

    it('should handle SCHEDULED pause type', async () => {
      const updatedSubscription = { ...mockSubscription, status: 'paused' };
      const scheduledContext = {
        ...mockContext,
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-15')),
          pause_type: PauseType.SCHEDULED,
        },
      };
      const activateScheduledPauseSpy = jest.spyOn(
        handler as any,
        'activateScheduledPause',
      );
      activateScheduledPauseSpy.mockResolvedValue(scheduledContext);

      const result = await handler.pauseSubscription(scheduledContext);

      expect(activateScheduledPauseSpy).toHaveBeenCalledWith(scheduledContext);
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

  describe('rollback', () => {
    it('should call reactivatePausedSubs with the previous state', async () => {
      const prevContext = {
        prevChargebeeState: { id: 'sub_123' } as any,
      };

      await handler.rollback(prevContext);

      expect(chargebeeService.reactivatePausedSubs).toHaveBeenCalledWith(
        'sub_123',
      );
    });
  });

  describe('activateInstantPause', () => {
    it('should call ChargebeeService.pauseSubscriptionInstantly', async () => {
      const subscriptionMock = { id: 'sub_123' };
      chargebeeService.pauseSubscriptionInstantly.mockResolvedValue(
        subscriptionMock as any,
      );

      const result = await handler['activateInstantPause'](mockContext);

      expect(chargebeeService.pauseSubscriptionInstantly).toHaveBeenCalled();
      expect(result.chargebeeSubscription).toEqual(subscriptionMock);
    });
  });

  describe('activateScheduledPause', () => {
    it('should call ChargebeeService.pauseSubscriptionSchedule', async () => {
      const subscriptionMock = { id: 'sub_123' };
      chargebeeService.pauseSubscriptionSchedule.mockResolvedValue(
        subscriptionMock as any,
      );

      const result = await handler['activateScheduledPause'](mockContext);

      expect(chargebeeService.pauseSubscriptionSchedule).toHaveBeenCalled();
      expect(result.chargebeeSubscription).toEqual(subscriptionMock);
    });
  });
});

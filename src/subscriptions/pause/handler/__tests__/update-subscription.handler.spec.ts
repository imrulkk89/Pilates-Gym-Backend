import { Test, TestingModule } from '@nestjs/testing';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { PauseRepository } from '../../repository/pause.repository';
import {
  UpdateSubscriptionHandler,
  PrevContext,
} from '../update-subscription.handler';
import { PauseContext } from '../context/pause-context';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

class TestableUpdateSubscriptionHandler extends UpdateSubscriptionHandler {
  public execute(context: PauseContext) {
    return super.execute(context);
  }

  public cloneContext(context: PauseContext) {
    return super.cloneContext(context);
  }

  public rollback(prevContext: PrevContext) {
    return super.rollback(prevContext);
  }

  public calculateNewCreditEndDate(
    pauseInfo: PauseSubscriptionDto,
    oldCreditEndDate: Date,
    studioTimezone: string,
  ) {
    return super.calculateNewCreditEndDate(
      pauseInfo,
      oldCreditEndDate,
      studioTimezone,
    );
  }
}

describe('UpdateSubscriptionHandler', () => {
  let handler: TestableUpdateSubscriptionHandler;
  let pauseRepository: jest.Mocked<PauseRepository>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableUpdateSubscriptionHandler,
        {
          provide: PauseRepository,
          useValue: {
            updateSubscription: jest.fn(),
          },
        },
      ],
    }).compile();

    handler = module.get<TestableUpdateSubscriptionHandler>(
      TestableUpdateSubscriptionHandler,
    );
    pauseRepository = module.get<PauseRepository>(
      PauseRepository,
    ) as jest.Mocked<PauseRepository>;
  });

  describe('execute', () => {
    it('should update the subscription and return updated context', async () => {
      const context: PauseContext = {
        chargebeeSubscription: {},
        pauseInfo: {
          pause_date: '2024-01-01T00:00:00+00:00',
          resume_date: '2024-01-10T00:00:00+00:00',
          pause_type: PauseType.INSTANT,
        },
        subscriptionDetails: {
          studio: { timezone: 'Australia/Perth' },
          credit_end_date: new Date('2024-01-15'),
          chargebee_id: 'sub_123',
        },
      } as unknown as PauseContext;

      // 2024-01-15 + 9 days = 2024-01-24
      const expectedNewCreditEndDate = new Date('2024-01-24');

      const updatedSubscriptionDetails = {
        ...context.subscriptionDetails,
        credit_end_date: expectedNewCreditEndDate,
      };

      pauseRepository.updateSubscription.mockResolvedValueOnce(
        updatedSubscriptionDetails,
      );

      const result = await handler.execute(context);

      expect(pauseRepository.updateSubscription).toHaveBeenCalledWith(
        context.chargebeeSubscription,
        PauseType.INSTANT,
        expectedNewCreditEndDate,
      );
      expect(result.subscriptionDetails).toEqual(updatedSubscriptionDetails);
    });
  });

  describe('cloneContext', () => {
    it('should return the previous context with correct fields', () => {
      // Arrange
      const context: PauseContext = {
        pauseInfo: {
          pause_date: new Date().toString(),
          resume_date: new Date().toString(),
          pause_type: PauseType.INSTANT,
        },
        subscriptionDetails: {
          chargebee_id: 'sub_123',
          end_date: new Date('2025-01-15'),
          activated_date: new Date('2025-01-01'),
          next_billing_date: new Date('2025-02-01'),
        },
      } as unknown as PauseContext;

      // Act
      const result = handler.cloneContext(context);

      // Assert
      expect(result).toEqual({
        chargebee_id: 'sub_123',
        pause_date: null,
        resume_date: null,
        current_term_end: expect.any(Number),
        activated_at: expect.any(Number),
        next_billing_at: expect.any(Number),
        status: SubscriptionStatus.ACTIVE,
        pause_type: PauseType.INSTANT,
      });
    });
  });

  describe('rollback', () => {
    it('should call pauseRepository.updateSubscription with the previous context', async () => {
      // Arrange
      const prevContext: PrevContext = {
        chargebee_id: 'sub_123',
        pause_date: 15646546,
        resume_date: 46876464,
        current_term_end: 433544,
        activated_at: 7455158,
        next_billing_at: 9514753,
        status: SubscriptionStatus.ACTIVE,
        pause_type: PauseType.INSTANT,
      };

      // Act
      await handler.rollback(prevContext);

      // Assert
      expect(pauseRepository.updateSubscription).toHaveBeenCalledWith(
        prevContext,
        PauseType.INSTANT,
      );
    });
  });

  describe('calculateNewCreditEndDate', () => {
    it('should calculate the new credit end date correctly', async () => {
      // Arrange
      const pauseInfo: PauseSubscriptionDto = {
        pause_date: '2024-01-01T00:00:00+00:00',
        resume_date: '2024-01-10T00:00:00+00:00',
        pause_type: PauseType.INSTANT,
      };
      const oldCreditEndDate = new Date('2024-01-15');
      const studioTimezone = 'Australia/Perth';

      // Act
      const result = await handler.calculateNewCreditEndDate(
        pauseInfo,
        oldCreditEndDate,
        studioTimezone,
      );

      // 2024-01-15 + 9 days = 2024-01-24
      expect(result).toEqual(new Date('2024-01-24'));
    });
  });
});

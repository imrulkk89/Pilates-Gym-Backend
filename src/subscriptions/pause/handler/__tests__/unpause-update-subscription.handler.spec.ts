import { Test, TestingModule } from '@nestjs/testing';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { PauseRepository } from '../../repository/pause.repository';
import { PrevContext } from '../update-subscription.handler';
import { PauseContext } from '../context/pause-context';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';

import { differenceInDays, formatISO, subDays } from 'date-fns';
import { UnpauseUpdateSubscriptionHandler } from '../unpause-update-subscription.handler';
import { HelperService } from 'src/helpers/helper.service';

class TestableUnpauseUpdateSubscriptionHandler extends UnpauseUpdateSubscriptionHandler {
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

describe('UnpauseUpdateSubscriptionHandler', () => {
  const MANUAL_RESUME_DATE = new Date('2024-01-10');

  let handler: TestableUnpauseUpdateSubscriptionHandler;
  let pauseRepository: jest.Mocked<PauseRepository>;
  let helperService: jest.Mocked<HelperService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableUnpauseUpdateSubscriptionHandler,
        {
          provide: PauseRepository,
          useValue: {
            updateSubscription: jest.fn(),
          },
        },
        {
          provide: HelperService,
          useValue: {
            getCurrentDate: jest.fn(),
          },
        },
      ],
    }).compile();

    handler = module.get<TestableUnpauseUpdateSubscriptionHandler>(
      TestableUnpauseUpdateSubscriptionHandler,
    );
    pauseRepository = module.get<PauseRepository>(
      PauseRepository,
    ) as jest.Mocked<PauseRepository>;

    helperService = module.get<jest.Mocked<HelperService>>(HelperService);
    helperService.getCurrentDate.mockResolvedValueOnce(MANUAL_RESUME_DATE);
  });

  describe('execute', () => {
    it('should update the subscription and return updated context', async () => {
      const context: PauseContext = {
        chargebeeSubscription: {},
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-15')),
          pause_type: PauseType.INSTANT,
        },
        subscriptionDetails: {
          studio: { timezone: 'Australia/Perth' },
          credit_end_date: new Date('2025-01-15'),
          chargebee_id: 'sub_123',
        },
      } as unknown as PauseContext;

      const dayDiff = differenceInDays(
        context.pauseInfo.resume_date,
        MANUAL_RESUME_DATE,
      );

      const expectedNewCreditEndDate = subDays(
        context.subscriptionDetails.credit_end_date,
        dayDiff,
      );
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
        null,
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
          pause_date: formatISO(new Date()),
          resume_date: formatISO(new Date()),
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
        pause_date: formatISO(new Date('2024-01-01')),
        resume_date: formatISO(new Date('2024-01-15')),
        pause_type: PauseType.INSTANT,
      };
      const oldCreditEndDate = new Date('2025-01-15');
      const studioTimezone = 'Australia/Perth';

      // Act
      const result = await handler.calculateNewCreditEndDate(
        pauseInfo,
        oldCreditEndDate,
        studioTimezone,
      );

      const dayDiff = differenceInDays(
        pauseInfo.resume_date,
        MANUAL_RESUME_DATE,
      );

      // Assert
      expect(result).toEqual(subDays(oldCreditEndDate, dayDiff));
    });
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { PauseContext } from '../context/pause-context';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { formatISO } from 'date-fns';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { AnalyticsService } from 'src/segment/analytics.service';
import { mockSubscriptionDetails } from './__mocks__/constants.mocks';
import { UnpauseAnalyticsHandler } from '../unpause-analytics.handler';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

class TestableUnpauseAnalyticsHandler extends UnpauseAnalyticsHandler {
  public async execute(context: PauseContext): Promise<PauseContext> {
    return super.execute(context);
  }
}

describe('UnpauseAnalyticsHandler', () => {
  let handler: TestableUnpauseAnalyticsHandler;
  let analyticsService: jest.Mocked<AnalyticsService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableUnpauseAnalyticsHandler,
        {
          provide: AnalyticsService,
          useValue: {
            track: jest.fn(),
            identify: jest.fn(),
          },
        },
      ],
    }).compile();

    handler = module.get<TestableUnpauseAnalyticsHandler>(
      TestableUnpauseAnalyticsHandler,
    );
    analyticsService = module.get(
      AnalyticsService,
    ) as jest.Mocked<AnalyticsService>;
  });

  describe('execute', () => {
    it('should call track and identify methods in analytics service on unpause', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-10')),
          pause_type: PauseType.INSTANT,
        },
        subscriptionDetails: mockSubscriptionDetails as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      const result = await handler.execute(context);

      expect(analyticsService.track).toHaveBeenCalledWith(
        'UNDO_PAUSE_SUB',
        { userId: context.subscriptionDetails.user_id },
        {
          studio_id: context.subscriptionDetails.studio_id,
          studio: context.subscriptionDetails.studio.name,
          plan: context.subscriptionDetails.chargebee.name,
          plan_cadence: context.subscriptionDetails.billing_period,
          all_access: !!context.subscriptionDetails.all_access,
          pause_date: context.subscriptionDetails.pause_date,
          resume_date: context.subscriptionDetails.resume_date,
          membership_end_date: context.subscriptionDetails.end_date,
          membership_start_date: context.subscriptionDetails.start_date,
          country: context.subscriptionDetails.user.country.name,
        },
      );

      expect(analyticsService.identify).toHaveBeenCalledWith(
        context.subscriptionDetails.user_id,
        {
          membership_status: SubscriptionStatus.ACTIVE,
        },
      );

      expect(result).toEqual(context);
    });

    it('should NOT call any methods in analytics service if admin action', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-10')),
          pause_type: PauseType.INSTANT,
          is_admin_action: true,
        },
        subscriptionDetails: mockSubscriptionDetails as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      const result = await handler.execute(context);

      expect(analyticsService.track).not.toHaveBeenCalled();
      expect(analyticsService.identify).not.toHaveBeenCalled();

      expect(result).toEqual(context);
    });

    it('should NOT throw when there is an error in analytics service', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-10')),
          pause_type: PauseType.INSTANT,
          is_admin_action: true,
        },
        subscriptionDetails: mockSubscriptionDetails as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      analyticsService.track.mockRejectedValueOnce(new Error('Error tracking'));

      const result = await handler.execute(context);

      expect(analyticsService.track).not.toHaveBeenCalled();
      expect(analyticsService.identify).not.toHaveBeenCalled();

      expect(result).toEqual(context);
    });
  });
});

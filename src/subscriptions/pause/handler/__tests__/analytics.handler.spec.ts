import * as Sentry from '@sentry/nestjs';
import { formatISO, isSameDay } from 'date-fns';
import { Test, TestingModule } from '@nestjs/testing';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { AnalyticsHandler, AnalyticsOptions } from '../analytics.handler';
import { AnalyticsService } from 'src/segment/analytics.service';
import { PauseType } from 'src/subscriptions/types/pauseType';
import { HelperService } from 'src/helpers/helper.service';
import { PauseContext } from '../context/pause-context';
import { mockSubscriptionDetails } from './__mocks__/constants.mocks';

jest.mock('@sentry/nestjs');
jest.mock('date-fns', () => ({
  ...jest.requireActual('date-fns'),
  isSameDay: jest.fn(),
}));

class TestableAnalyticsHandler extends AnalyticsHandler {
  async execute(context: PauseContext): Promise<PauseContext> {
    return super.execute(context);
  }

  async getPauseAction(
    pauseInfo: PauseSubscriptionDto,
    subscriptionDetails: SubscriptionDetails,
  ): Promise<string> {
    return super.getPauseAction(pauseInfo, subscriptionDetails);
  }

  getAnalyticsOptions(
    pauseAction: string,
    subscriptionDetails: SubscriptionDetails,
  ): AnalyticsOptions {
    return super.getAnalyticsOptions(pauseAction, subscriptionDetails);
  }
}

describe('AnalyticsHandler', () => {
  let handler: TestableAnalyticsHandler;
  let analyticsService: AnalyticsService;
  let helperService: HelperService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableAnalyticsHandler,
        {
          provide: AnalyticsService,
          useValue: {
            track: jest.fn(),
            identify: jest.fn(),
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

    handler = module.get<TestableAnalyticsHandler>(TestableAnalyticsHandler);
    analyticsService = module.get<AnalyticsService>(AnalyticsService);
    helperService = module.get<HelperService>(HelperService);
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableAnalyticsHandler,
        {
          provide: AnalyticsService,
          useValue: {
            track: jest.fn(),
            identify: jest.fn(),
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

    handler = module.get<TestableAnalyticsHandler>(TestableAnalyticsHandler);
    analyticsService = module.get<AnalyticsService>(AnalyticsService);
    helperService = module.get<HelperService>(HelperService);
  });

  describe('execute', () => {
    it('should not track analytics if is_admin_action is true', async () => {
      const context: PauseContext = {
        pauseInfo: { is_admin_action: true } as PauseSubscriptionDto,
        subscriptionDetails: mockSubscriptionDetails as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      const result = await handler.execute(context);

      expect(result).toBe(context);
      expect(analyticsService.track).not.toHaveBeenCalled();
      expect(analyticsService.identify).not.toHaveBeenCalled();
    });

    it('should track analytics if the pause starts', async () => {
      const context: PauseContext = {
        pauseInfo: { is_admin_action: false } as PauseSubscriptionDto,
        subscriptionDetails: mockSubscriptionDetails as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      (helperService.getCurrentDate as jest.Mock).mockResolvedValue(new Date());
      (isSameDay as jest.Mock).mockReturnValue(true);

      const result = await handler.execute(context);

      expect(result).toBe(context);
      expect(analyticsService.track).toHaveBeenCalledWith(
        'PAUSE_SUB',
        { userId: 'user-1' },
        expect.any(Object),
      );
      expect(analyticsService.identify).toHaveBeenCalledWith('user-1', {
        membership_status: 'active',
      });
    });

    it('should handle errors and capture exception with Sentry', async () => {
      const context: PauseContext = {
        pauseInfo: { is_admin_action: false } as PauseSubscriptionDto,
        subscriptionDetails: mockSubscriptionDetails as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription, // Add appropriate type here
      };

      (helperService.getCurrentDate as jest.Mock).mockResolvedValue(new Date());
      (isSameDay as jest.Mock).mockReturnValue(true);
      (analyticsService.track as jest.Mock).mockRejectedValue(
        new Error('Test Error'),
      );

      const result = await handler.execute(context);

      expect(result).toBe(context);
      expect(Sentry.captureException).toHaveBeenCalledWith(
        new Error('Test Error'),
      );
    });
  });

  describe('getPauseAction', () => {
    let helperService: HelperService;
    let handler: TestableAnalyticsHandler;

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          TestableAnalyticsHandler,
          {
            provide: AnalyticsService,
            useValue: {
              track: jest.fn(),
              identify: jest.fn(),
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

      handler = module.get<TestableAnalyticsHandler>(TestableAnalyticsHandler);
      analyticsService = module.get<AnalyticsService>(AnalyticsService);
      helperService = module.get<HelperService>(HelperService);
    });

    it('should return "start" if pause_date is today', async () => {
      const pauseInfo = {} as PauseSubscriptionDto;
      const subscriptionDetails = {
        pause_date: new Date(),
      } as SubscriptionDetails;

      (helperService.getCurrentDate as jest.Mock).mockResolvedValue(new Date());
      (isSameDay as jest.Mock).mockReturnValue(true);

      const result = await handler.getPauseAction(
        pauseInfo,
        subscriptionDetails,
      );

      expect(result).toBe('start');
    });

    it('should return "end" if resume_date is not today and subscription resume_date is null', async () => {
      const pauseInfo = {
        resume_date: formatISO(new Date()),
        pause_date: formatISO(new Date()),
        pause_type: PauseType.INSTANT,
      } as PauseSubscriptionDto;

      const subscriptionDetails = { resume_date: null } as SubscriptionDetails;

      (helperService.getCurrentDate as jest.Mock).mockResolvedValue(new Date());
      (isSameDay as jest.Mock).mockReturnValue(false);

      const result = await handler.getPauseAction(
        pauseInfo,
        subscriptionDetails,
      );

      expect(result).toBe('end');
    });

    it('should return "scheduled" if subscription resume_date is not null', async () => {
      const pauseInfo = {} as PauseSubscriptionDto;
      const subscriptionDetails = {
        resume_date: new Date(),
      } as SubscriptionDetails;

      const result = await handler.getPauseAction(
        pauseInfo,
        subscriptionDetails,
      );

      expect(result).toBe('scheduled');
    });
  });

  describe('getAnalyticsOptions', () => {
    let handler: TestableAnalyticsHandler;

    beforeEach(async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          TestableAnalyticsHandler,
          {
            provide: AnalyticsService,
            useValue: {
              track: jest.fn(),
              identify: jest.fn(),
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

      handler = module.get<TestableAnalyticsHandler>(TestableAnalyticsHandler);
      analyticsService = module.get<AnalyticsService>(AnalyticsService);
      helperService = module.get<HelperService>(HelperService);
    });

    it('should return correct analytics options for "start" action', () => {
      const result = handler.getAnalyticsOptions(
        'start',
        mockSubscriptionDetails as SubscriptionDetails,
      );
      expect(result).toEqual({
        eventName: 'PAUSE_SUB',
        properties: expect.any(Object),
      });
    });

    it('should return correct analytics options for "expired" action', () => {
      const result = handler.getAnalyticsOptions(
        'expired',
        mockSubscriptionDetails as SubscriptionDetails,
      );

      expect(result).toEqual({
        eventName: 'PAUSE_EXPIRES',
        properties: expect.any(Object),
      });
    });

    it('should return correct analytics options for "end" action', () => {
      const result = handler.getAnalyticsOptions(
        'end',
        mockSubscriptionDetails as SubscriptionDetails,
      );

      expect(result).toEqual({
        eventName: 'END_PAUSE',
        properties: expect.any(Object),
      });
    });

    it('should return correct analytics options for "scheduled" action', () => {
      const result = handler.getAnalyticsOptions(
        'scheduled',
        mockSubscriptionDetails as SubscriptionDetails,
      );

      expect(result).toEqual({
        eventName: 'PAUSE_SCHEDULED',
        properties: expect.any(Object),
      });
    });
  });
});

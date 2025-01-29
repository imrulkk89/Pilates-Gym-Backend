import { Test, TestingModule } from '@nestjs/testing';
import * as Sentry from '@sentry/nestjs';
import { formatISO } from 'date-fns';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { EmailHandler } from '../email.handler';
import { SocketlabsService } from 'src/socketlabs/socketlabs.service';
import { ConfigService } from '@nestjs/config';
import { HelperService } from 'src/helpers/helper.service';
import { pauseEmailTemplateMapping } from '../../../helpers/index';
import { PauseContext } from '../context/pause-context';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { PauseType } from 'src/subscriptions/types/pauseType';

jest.mock('@sentry/nestjs', () => ({
  getCurrentScope: jest.fn().mockReturnValue({
    setTransactionName: jest.fn().mockReturnThis(),
    captureException: jest.fn(),
  }),
}));

describe('EmailHandler', () => {
  let handler: EmailHandler;
  let socketLabsService: SocketlabsService;
  let helperService: HelperService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailHandler,
        {
          provide: SocketlabsService,
          useValue: {
            sendEmail: jest.fn(),
          },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue('http://client.url'),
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

    handler = module.get<EmailHandler>(EmailHandler);
    socketLabsService = module.get<SocketlabsService>(SocketlabsService);
    helperService = module.get<HelperService>(HelperService);
  });

  describe('execute', () => {
    it('should send an email with the correct options', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-10')),
          pause_type: PauseType.INSTANT,
        } as PauseSubscriptionDto,
        subscriptionDetails: {
          user: {
            email: 'test@example.com',
            first_name: 'John',
          },
          pause_date: new Date('2024-01-01'),
          resume_date: new Date('2024-01-10'),
          studio: {
            timezone: 'Australia/Sydney',
          },
        } as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      jest.spyOn(handler as any, 'getPauseAction').mockResolvedValue('start');
      jest.spyOn(handler as any, 'getEmailOptions').mockReturnValue({
        member_first_name: 'John',
        pause_start_date: '01-Jan-2024',
        pause_resume_date: '10-Jan-2024',
        cta_link: 'http://client.url/change-plan',
      });

      await handler.execute(context);

      expect(socketLabsService.sendEmail).toHaveBeenCalledWith(
        'test@example.com',
        {
          ...pauseEmailTemplateMapping['start'],
          mergeData: {
            member_first_name: 'John',
            pause_start_date: '01-Jan-2024',
            pause_resume_date: '10-Jan-2024',
            cta_link: 'http://client.url/change-plan',
          },
        },
      );
    });

    it('should capture exception with Sentry on error', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-10')),
          pause_type: PauseType.INSTANT,
        } as PauseSubscriptionDto,
        subscriptionDetails: {
          user: {
            email: 'test@example.com',
            first_name: 'John',
          },
          pause_date: new Date('2024-01-01'),
          resume_date: new Date('2024-01-10'),
          studio: {
            timezone: 'Australia/Sydney',
          },
        } as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      jest.spyOn(handler as any, 'getPauseAction').mockResolvedValue('start');
      jest.spyOn(handler as any, 'getEmailOptions').mockReturnValue({
        member_first_name: 'John',
        pause_start_date: '01-Jan-2024',
        pause_resume_date: '10-Jan-2024',
        cta_link: 'http://client.url/change-plan',
      });

      const error = new Error('Test Error');
      (socketLabsService.sendEmail as jest.Mock).mockRejectedValue(error);

      await handler.execute(context);

      expect(
        Sentry.getCurrentScope().setTransactionName('Pause - Email error')
          .captureException,
      ).toHaveBeenCalledWith(error);
    });
  });

  describe('getPauseAction', () => {
    it('should return "start" if pause_date is today', async () => {
      const subscriptionDetails = {
        pause_date: new Date('2024-01-01'),
      } as SubscriptionDetails;
      const pauseInfo = {} as PauseSubscriptionDto;

      (helperService.getCurrentDate as jest.Mock).mockResolvedValue(
        new Date('2024-01-01'),
      );

      const result = await handler['getPauseAction'](
        subscriptionDetails,
        pauseInfo,
      );

      expect(result).toBe('start');
    });

    it('should return "end_scheduled" if resume_date is null and pause_date is after today', async () => {
      const subscriptionDetails = {
        pause_date: new Date('2024-01-02'),
        resume_date: null,
      } as SubscriptionDetails;
      const pauseInfo = {
        pause_date: formatISO(new Date('2024-01-02')),
        resume_date: formatISO(new Date('2024-01-10')),
        pause_type: PauseType.INSTANT,
      } as PauseSubscriptionDto;

      (helperService.getCurrentDate as jest.Mock).mockResolvedValue(
        new Date('2024-01-01'),
      );

      const result = await handler['getPauseAction'](
        subscriptionDetails,
        pauseInfo,
      );

      expect(result).toBe('end_scheduled');
    });

    it('should return "end" if resume_date is null and pause_date is before or equal to today', async () => {
      const subscriptionDetails = {
        pause_date: new Date('2024-01-01'),
        resume_date: null,
      } as SubscriptionDetails;
      const pauseInfo = {
        pause_date: formatISO(new Date('2024-01-01')),
        resume_date: formatISO(new Date('2024-01-10')),
        pause_type: PauseType.INSTANT,
      } as PauseSubscriptionDto;

      (helperService.getCurrentDate as jest.Mock).mockResolvedValue(
        new Date('2024-01-02'),
      );

      const result = await handler['getPauseAction'](
        subscriptionDetails,
        pauseInfo,
      );

      expect(result).toBe('end');
    });

    it('should return "scheduled" if resume_date is not null', async () => {
      const subscriptionDetails = {
        resume_date: new Date('2024-01-10'),
      } as SubscriptionDetails;
      const pauseInfo = {} as PauseSubscriptionDto;

      const result = await handler['getPauseAction'](
        subscriptionDetails,
        pauseInfo,
      );

      expect(result).toBe('scheduled');
    });
  });

  describe('getEmailOptions', () => {
    it('should return correct email options for "start" action', () => {
      const subscriptionDetails = {
        user: {
          first_name: 'John',
        },
        pause_date: new Date('2024-01-01'),
        resume_date: new Date('2024-01-10'),
        studio: {
          timezone: 'Australia/Sydney',
        },
      } as SubscriptionDetails;
      const pauseInfo = {} as PauseSubscriptionDto;

      const result = handler['getEmailOptions'](
        subscriptionDetails,
        pauseInfo,
        'start',
      );

      expect(result).toEqual({
        member_first_name: 'John',
        pause_start_date: '01-Jan-2024',
        pause_resume_date: '10-Jan-2024',
        cta_link: 'http://client.url/change-plan',
      });
    });

    it('should return correct email options for "end" action', () => {
      const subscriptionDetails = {
        user: {
          first_name: 'John',
        },
        studio: {
          timezone: 'Australia/Sydney',
        },
      } as SubscriptionDetails;
      const pauseInfo = {} as PauseSubscriptionDto;

      const result = handler['getEmailOptions'](
        subscriptionDetails,
        pauseInfo,
        'end',
      );

      expect(result).toEqual({
        member_first_name: 'John',
        cta_link: 'http://client.url/book',
      });
    });

    it('should return correct email options for "end_scheduled" action', () => {
      const subscriptionDetails = {
        user: {
          first_name: 'John',
        },
        pause_date: new Date('2024-01-01'),
        resume_date: new Date('2024-01-10'),
        studio: {
          timezone: 'Australia/Sydney',
        },
      } as SubscriptionDetails;
      const pauseInfo = {} as PauseSubscriptionDto;

      const result = handler['getEmailOptions'](
        subscriptionDetails,
        pauseInfo,
        'end_scheduled',
      );

      expect(result).toEqual({
        member_first_name: 'John',
        pause_start_date: '01-Jan-2024',
        pause_resume_date: '10-Jan-2024',
        cta_link: 'http://client.url/membership',
      });
    });

    it('should return correct email options for "scheduled" action', () => {
      const subscriptionDetails = {
        user: {
          first_name: 'John',
        },
        pause_date: new Date('2024-01-01'),
        resume_date: new Date('2024-01-10'),
        studio: {
          timezone: 'Australia/Sydney',
        },
      } as SubscriptionDetails;
      const pauseInfo = {} as PauseSubscriptionDto;

      const result = handler['getEmailOptions'](
        subscriptionDetails,
        pauseInfo,
        'scheduled',
      );

      expect(result).toEqual({
        subject: 'Your membership will pause on 01-Jan-2024',
        member_first_name: 'John',
        pause_start_date: '01-Jan-2024',
        pause_resume_date: '10-Jan-2024',
        cta_link: 'http://client.url/change-plan',
      });
    });
  });
});

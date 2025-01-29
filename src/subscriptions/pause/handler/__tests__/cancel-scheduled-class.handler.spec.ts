import { Test, TestingModule } from '@nestjs/testing';
import { Subscription as ChargebeeSubscription } from 'chargebee-typescript/lib/resources';
import { CancelScheduledClassHandler } from '../cancel-scheduled-class.handler';
import { BookingService } from 'src/booking/booking.service';
import { HelperService } from 'src/helpers/helper.service';
import { PauseContext } from '../context/pause-context';
import { BookingDetails } from 'src/booking/types';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';
import { formatISO } from 'date-fns';
import { PauseType } from 'src/subscriptions/types/pauseType';
import {
  mockBookingSettings,
  subscriptionDetails,
} from './__mocks__/constants.mocks';

const mockStudio = {
  id: 'studio-1',
  name: 'Test Studio',
  email: 'test@studio.com',
  phone_number: '1234567890',
  kisi_group_id: 'kisi-1',
  cms_page_slug: 'test-studio',
  cms_waitlist_url: 'http://test.com',
  facebook: 'fb.com',
  instagram: 'insta.com',
  website_url: 'test.com',
  city: 'Test City',
  address_1: '123 Test St',
  address_2: null,
  seat: 20,
  occupied: 10,
  machine: 15,
  lat: -31.9523,
  long: 115.8613,
  state_id: 'state-1',
  country_id: 'country-1',
  postal_code: '6000',
  timezone: 'Australia/Perth',
  created_at: new Date(),
  updated_at: new Date(),
  booking_settings: mockBookingSettings,
};

const mockClassType = {
  id: 'class-type-1',
  name: 'Test Class',
  description: 'Test Description',
  image_url: 'test.jpg',
  created_at: new Date(),
  updated_at: new Date(),
};

const mockClassInstance = {
  id: 'class-1',
  class_template_id: 'template-1',
  class_type_id: 'class-type-1',
  start_time: '09:00',
  end_time: '10:00',
  start_date: new Date(),
  end_date: new Date(),
  class_size: 10,
  auto_created: false,
  is_deleted: false,
  created_at: new Date(),
  updated_at: new Date(),
  class_type: mockClassType,
};

class TestableCancelScheduledClassHandler extends CancelScheduledClassHandler {
  public async execute(context: PauseContext): Promise<PauseContext> {
    return super.execute(context);
  }

  public async findAllBookedClass(
    subscriptionDetails: SubscriptionDetails,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<BookingDetails[]> {
    return super.findAllBookedClass(subscriptionDetails, pauseInfo);
  }
}

describe('CancelScheduledClassHandler', () => {
  let handler: TestableCancelScheduledClassHandler;
  let bookingService: jest.Mocked<BookingService>;
  let helperService: jest.Mocked<HelperService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TestableCancelScheduledClassHandler,
        {
          provide: BookingService,
          useValue: {
            findAll: jest.fn(),
            removeSingleBooking: jest.fn(),
            removeBooking: jest.fn(),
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

    handler = module.get<TestableCancelScheduledClassHandler>(
      TestableCancelScheduledClassHandler,
    );
    bookingService = module.get(BookingService) as jest.Mocked<BookingService>;
    helperService = module.get(HelperService) as jest.Mocked<HelperService>;
  });

  describe('execute', () => {
    it('should cancel all scheduled classes within the pause period', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-10')),
          pause_type: PauseType.INSTANT,
        },
        subscriptionDetails: subscriptionDetails as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      const mockBookings: BookingDetails[] = [
        {
          id: 'booking-1',
          class_id: 'class-1',
          studio_id: 'studio-1',
          user_id: 'user-1',
          date: new Date('2024-01-02'),
          created_at: new Date(),
          updated_at: new Date(),
          studio: mockStudio,
          class: mockClassInstance,
          credit_record: null,
        } as BookingDetails,
        {
          id: 'booking-2',
          class_id: 'class-2',
          studio_id: 'studio-1',
          user_id: 'user-1',
          date: new Date('2024-01-05'),
          created_at: new Date(),
          updated_at: new Date(),
          studio: mockStudio,
          class: mockClassInstance,
          credit_record: null,
        } as BookingDetails,
      ];

      jest
        .spyOn(handler as any, 'findAllBookedClass')
        .mockResolvedValueOnce(mockBookings);

      bookingService.removeSingleBooking = jest
        .fn()
        .mockResolvedValueOnce(mockBookings[0])
        .mockResolvedValueOnce(mockBookings[1]);

      const result = await handler.execute(context);

      expect(handler['findAllBookedClass']).toHaveBeenCalledWith(
        context.subscriptionDetails,
        context.pauseInfo,
      );

      for (const booking of mockBookings) {
        expect(bookingService.removeSingleBooking).toHaveBeenCalledWith(
          booking.id,
        );
      }

      expect(result).toEqual(context);
    });

    it('should not attempt to cancel if no classes are found', async () => {
      const context: PauseContext = {
        pauseInfo: {
          pause_date: formatISO(new Date('2024-01-01')),
          resume_date: formatISO(new Date('2024-01-10')),
          pause_type: PauseType.INSTANT,
        },
        subscriptionDetails: subscriptionDetails as SubscriptionDetails,
        chargebeeSubscription: {} as ChargebeeSubscription,
      };

      jest
        .spyOn(handler as any, 'findAllBookedClass')
        .mockResolvedValueOnce([]);

      const result = await handler.execute(context);

      expect(handler['findAllBookedClass']).toHaveBeenCalledWith(
        context.subscriptionDetails,
        context.pauseInfo,
      );
      expect(bookingService.removeBooking).not.toHaveBeenCalled();
      expect(result).toEqual(context);
    });
  });

  describe('findAllBookedClass', () => {
    it('should return only future booked classes in the pause period', async () => {
      const pauseInfo: PauseSubscriptionDto = {
        pause_date: formatISO(new Date('2024-01-01')),
        resume_date: formatISO(new Date('2024-01-10')),
        pause_type: PauseType.INSTANT,
      };

      const mockBookings: BookingDetails[] = [
        {
          id: 'booking-1',
          class_id: 'class-1',
          studio_id: 'studio-1',
          user_id: 'user-1',
          date: new Date('2024-01-02'),
          created_at: new Date(),
          updated_at: new Date(),
          studio: mockStudio,
          class: mockClassInstance,
          credit_record: null,
        } as BookingDetails,
        {
          id: 'booking-2',
          class_id: 'class-2',
          studio_id: 'studio-1',
          user_id: 'user-1',
          date: new Date('2023-12-31'),
          created_at: new Date(),
          updated_at: new Date(),
          studio: mockStudio,
          class: mockClassInstance,
          credit_record: null,
        } as BookingDetails,
      ];

      const today = new Date('2024-01-01');
      helperService.getCurrentDate.mockResolvedValue(today);
      bookingService.findAll.mockResolvedValue(mockBookings);

      const result = await handler.findAllBookedClass(
        subscriptionDetails,
        pauseInfo,
      );

      expect(bookingService.findAll).toHaveBeenCalledWith('user-1', {
        startDate: pauseInfo.pause_date,
        endDate: pauseInfo.resume_date,
      });

      expect(result).toEqual([mockBookings[0]]);
    });
  });
});

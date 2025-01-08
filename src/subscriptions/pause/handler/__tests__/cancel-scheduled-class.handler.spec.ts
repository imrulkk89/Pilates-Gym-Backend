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
import { FillStrategy } from '@prisma/client';
import { PauseType } from 'src/subscriptions/types/pauseType';

//import { toZonedTime } from 'date-fns-tz';
// Mock data based on Prisma schema
const mockBookingSettings = {
  id: 'booking-settings-1',
  studio_id: 'studio-1',
  class_size: 10,
  time_table_weeks: 4,
  cancel_limit: 24,
  is_late_cancellation_charged: false,
  is_no_show_charged: false,
  is_wait_list_enabled: true,
  wait_list_spaces: 5,
  fill_strategy: FillStrategy.NOTIFY_EVERYONE,
  created_at: new Date(),
  updated_at: new Date(),
};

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
            remove: jest.fn(),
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
        subscriptionDetails: {
          id: 'sub-1',
          chargebee_id: 'cb-1',
          survey_id: 'survey-1',
          studio_id: 'studio-1',
          user_id: 'user-1',
          item: 'item-1',
          switch_item: null,
          switch_date: null,
          price_ids: [],
          all_access: null,
          start_date: new Date(),
          end_date: new Date(),
          activated_date: null,
          pause_date: null,
          resume_date: null,
          next_billing_date: null,
          credit_start_date: new Date(),
          credit_end_date: new Date(),
          meta_data: null,
          status: 'active',
          pause_type: PauseType.INSTANT,
          pause_period: [],
          created_at: new Date(),
          updated_at: new Date(),
          billing_period: 'monthly',
          coupon: null,
          studio: {
            id: 'studio-1',
            name: 'Studio Name',
            email: 'studio@example.com',
            phone_number: '1234567890',
            kisi_group_id: 'kisi-1',
            cms_page_slug: 'slug',
            cms_waitlist_url: 'url',
            facebook: 'facebook',
            instagram: 'instagram',
            website_url: 'website',
            city: 'city',
            address_1: 'address 1',
            address_2: 'address 2',
            seat: 10,
            occupied: 5,
            machine: 5,
            lat: 0,
            long: 0,
            state_id: 'state-1',
            country_id: 'country-1',
            postal_code: 'postal',
            timezone: 'timezone',
            created_at: new Date(),
            updated_at: new Date(),
            booking_settings: null,
            capacity_settings: null,
            country: null,
            state: null,
            opening_hours: null,
            schedules: [],
            waitlist: [],
            subscriptions: [],
            bookings: [],
          },
          user: {
            id: 'user-1',
            first_name: 'First',
            last_name: 'Last',
            email: 'user@example.com',
            chargebee_id: 'cb-1',
            kisi_id: 1,
            phone: '1234567890',
            password: 'password',
            refresh_token: 'token',
            reset_token: 'token',
            birth_date: new Date(),
            card_type: 'type',
            masked_card_number: '1234',
            card_exp_month: 1,
            card_exp_year: 2024,
            address_line_1: 'address 1',
            address_line_2: 'address 2',
            town_suburb: 'town',
            state: 'state',
            postcode: 'postcode',
            emergency_name: 'emergency',
            emergency_phone: '1234567890',
            marketing_email: false,
            marketing_sms: false,
            status: 'active',
            regular_credits: 0,
            non_expiring_credits: 0,
            has_late_cancellation: false,
            tokens: null,
            created_at: new Date(),
            updated_at: new Date(),
            deleted_at: null,
            billing_address: null,
            country_id: 'country-1',
            invoice: [],
            waitlist: null,
            subscription: null,
            country: null,
            Booking: [],
            interactions: [],
            credit_history: [],
            activity: [],
            notifications: [],
          },
          chargebee: {
            id: 'cb-1',
            order: 1,
            item_id: 'item-1',
            name: 'name',
            description: 'description',
            family_id: 'family-1',
            type: 'type',
            total_class: 10,
            class_price: 100,
            status: 'active',
            created_at: new Date(),
            updated_at: new Date(),
            meta_data: null,
            item_details: [],
            subscriptions: [],
            ScheduledSubscriptionChange: [],
          },
        } as SubscriptionDetails,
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

      const result = await handler.execute(context);

      expect(handler['findAllBookedClass']).toHaveBeenCalledWith(
        context.subscriptionDetails,
        context.pauseInfo,
      );

      for (const booking of mockBookings) {
        expect(bookingService.remove).toHaveBeenCalledWith(booking.id);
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
        subscriptionDetails: {
          id: 'sub-1',
          chargebee_id: 'cb_sub_1',
          survey_id: 'survey-1',
          studio_id: mockStudio.id,
          user_id: 'user-1',
          item: 'item-1',
          switch_item: null,
          switch_date: null,
          price_ids: [],
          all_access: null,
          start_date: new Date(),
          end_date: new Date(),
          activated_date: null,
          pause_date: null,
          resume_date: null,
          next_billing_date: null,
          credit_start_date: new Date(),
          credit_end_date: new Date(),
          meta_data: null,
          status: 'active',
          pause_type: PauseType.INSTANT,
          pause_period: [],
          created_at: new Date(),
          updated_at: new Date(),
          billing_period: 'monthly',
          coupon: null,
          studio: mockStudio,
          user: {} as any,
          chargebee: {} as any,
        } as SubscriptionDetails,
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
      expect(bookingService.remove).not.toHaveBeenCalled();
      expect(result).toEqual(context);
    });
  });

  describe('findAllBookedClass', () => {
    it('should return only future booked classes in the pause period', async () => {
      const subscriptionDetails: SubscriptionDetails = {
        id: 'sub-1',
        chargebee_id: 'cb_sub_1',
        survey_id: 'survey-1',
        studio_id: mockStudio.id,
        user_id: 'user-1',
        item: 'item-1',
        switch_item: null,
        switch_date: null,
        price_ids: [],
        all_access: null,
        start_date: new Date(),
        end_date: new Date(),
        activated_date: null,
        pause_date: null,
        resume_date: null,
        next_billing_date: null,
        credit_start_date: new Date(),
        credit_end_date: new Date(),
        meta_data: null,
        status: 'active',
        pause_type: PauseType.INSTANT,
        pause_period: [],
        created_at: new Date(),
        updated_at: new Date(),
        billing_period: 'monthly',
        coupon: null,
        studio: mockStudio,
        user: {} as any,
        chargebee: {} as any,
      } as SubscriptionDetails;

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

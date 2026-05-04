import { Booking, CreditType } from '@prisma/client';
import {
  AdminCreateBookingDto,
  CreateBookingDto,
} from 'src/booking/dto/create-booking.dto';
import { BookingWithClassAndStudio } from 'src/booking/types';
import { DeepPartial } from 'test/utils/deep-partial';
import { buildClassInstance } from './class-instance.factory';
import { buildBookingSettings, buildStudio } from './studio.factory';

type BookingClassOverrides = Omit<
  DeepPartial<BookingWithClassAndStudio['class']>,
  'class_type'
> & {
  class_type?: DeepPartial<BookingWithClassAndStudio['class']['class_type']>;
};

type BookingStudioOverrides = Omit<
  DeepPartial<BookingWithClassAndStudio['studio']>,
  'booking_settings'
> & {
  booking_settings?: DeepPartial<
    NonNullable<BookingWithClassAndStudio['studio']['booking_settings']>
  >;
};

type BookingWithClassAndStudioOverrides = Omit<
  DeepPartial<BookingWithClassAndStudio>,
  'class' | 'studio'
> & {
  class?: BookingClassOverrides;
  studio?: BookingStudioOverrides;
};

export const buildBooking = (overrides: DeepPartial<Booking> = {}): Booking => {
  const now = new Date();

  return {
    id: 'booking-1',
    class_id: 'class-instance-1',
    studio_id: 'studio-1',
    user_id: 'user-1',
    invoice_id: null,
    date: new Date('2030-01-10T23:00:00.000Z'),
    is_waitlist: false,
    waitlist_position: null,
    credit_history_id: 'credit-history-1',
    calendar_event_id: null,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    ...overrides,
  };
};

export const buildFullBooking = (
  overrides: BookingWithClassAndStudioOverrides = {},
): BookingWithClassAndStudio => {
  const now = new Date();
  const {
    class: classOverrides,
    studio: studioOverrides,
    ...bookingOverrides
  } = overrides;

  const defaultBooking = {
    ...buildBooking({
      created_at: now,
      updated_at: now,
    }),
    ...bookingOverrides,
  } as unknown as BookingWithClassAndStudio;

  const defaultClass = {
    ...buildClassInstance({
      id: defaultBooking.class_id,
      class_size: 10,
      end_date: new Date('2030-01-11T00:00:00.000Z'),
    }),
    class_type: {
      id: 'class-type-1',
      name: 'Reformer Foundations',
      description: 'Beginner-friendly reformer class.',
      image_url:
        'https://cdn.prontopilates.com/classes/reformer-foundations.jpg',
      created_at: now,
      updated_at: now,
      class_level_id: null,
      is_visible: true,
      deleted_at: null,
    },
  };

  const defaultStudio = {
    ...buildStudio({
      id: defaultBooking.studio_id,
      timezone: 'Australia/Melbourne',
      name: 'Pronto Richmond',
    }),
    booking_settings: buildBookingSettings({
      studio_id: defaultBooking.studio_id,
      is_no_show_charged: true,
      is_wait_list_enabled: true,
      wait_list_spaces: 4,
    }),
  };

  const mergedClass = {
    ...defaultClass,
    ...classOverrides,
    class_type: {
      ...defaultClass.class_type,
      ...classOverrides?.class_type,
    },
  };

  const mergedStudio = {
    ...defaultStudio,
    ...studioOverrides,
    booking_settings: {
      ...defaultStudio.booking_settings,
      ...studioOverrides?.booking_settings,
    },
  };

  return {
    ...defaultBooking,
    ...overrides,
    class: mergedClass,
    studio: mergedStudio,
  } as BookingWithClassAndStudio;
};

export const buildCreateBookingDto = (
  overrides: DeepPartial<CreateBookingDto> = {},
): CreateBookingDto => ({
  class_id: 'class-instance-1',
  studio_id: 'studio-1',
  date: new Date('2030-01-01T00:00:00.000Z'),
  is_waitlist: false,
  instance: true,
  credit_type: CreditType.REGULAR,
  ...overrides,
});

export const buildAdminCreateBookingDto = (
  overrides: DeepPartial<AdminCreateBookingDto> = {},
): AdminCreateBookingDto => ({
  ...buildCreateBookingDto(),
  user_id: 'user-1',
  ...overrides,
});

import { BookingSettings, FillStrategy, HomeStudio } from '@prisma/client';
import { DeepPartial } from 'test/utils/deep-partial';

export const buildStudio = (
  overrides: DeepPartial<HomeStudio> = {},
): HomeStudio => {
  const now = new Date();

  return {
    id: 'studio-1',
    name: 'Pronto Richmond',
    email: 'richmond@prontopilates.com',
    phone_number: '+61390001234',
    kisi_group_id: null,
    kisi_place_id: null,
    cms_page_slug: null,
    cms_waitlist_url: null,
    facebook: null,
    instagram: null,
    website_url: 'https://www.prontopilates.com/studios/richmond',
    city: 'Richmond',
    address_1: '1 Swan Street',
    address_2: null,
    plan_set_id: null,
    seat: null,
    occupied: null,
    machine: null,
    lat: -37.8225,
    long: 144.9987,
    google_maps_url: 'https://maps.google.com/?q=-37.8225,144.9987',
    google_maps_embed_url: 'https://www.google.com/maps/embed/v1/place?q=-37.8225,144.9987',
    state_id: 'state-vic',
    country_id: 'country-au',
    postal_code: '3000',
    timezone: 'Australia/Melbourne',
    show_annual_plans: true,
    description: 'Contemporary reformer Pilates studio.',
    images: ['https://cdn.prontopilates.com/studios/richmond-1.jpg'],
    created_at: now,
    updated_at: now,
    archived_at: null,
    verkadaDoorIds: [],
    ...overrides,
  };
};

export const buildBookingSettings = (
  overrides: DeepPartial<BookingSettings> = {},
): BookingSettings => {
  const now = new Date();

  return {
    id: 'booking-settings-1',
    studio_id: 'studio-1',
    class_size: 12,
    time_table_weeks: 4,
    cancel_limit: 12,
    is_late_cancellation_charged: true,
    is_no_show_charged: true,
    is_wait_list_enabled: true,
    wait_list_spaces: 4,
    created_at: now,
    updated_at: now,
    fill_strategy: FillStrategy.NOTIFY_EVERYONE,
    ...overrides,
  };
};

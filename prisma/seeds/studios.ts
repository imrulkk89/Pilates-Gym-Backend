import { State } from '@prisma/client';

const bookingSettings = {
  class_size: 10,
  time_table_weeks: 3,
  cancel_limit: 2,
  wait_list_spaces: 4,
};

export default function makeStudios(states: State[], countryId: string) {
  const VIC = states.find((state: State) => state.postal === 'VIC');
  const QLD = states.find((state: State) => state.postal === 'QLD');
  const WA = states.find((state: State) => state.postal === 'WA');

  const common = {
    email: 'admin@prontopilates.com',
    phone_number: '1300987933',
    address_1: null,
    address_2: null,
    seat: 30,
    occupied: 25,
    machine: 30,
    lat: null,
    long: null,
    country_id: countryId,
    images: [
      'https://picsum.photos/600/400',
      'https://picsum.photos/600/400',
      'https://picsum.photos/600/400',
    ],
  };

  return [
    {
      name: 'Applecross',
      ...common,
      city: 'Applecross',
      state_id: WA.id,
      kisi_group_id: '380366', // All-access group on Kisi Staging
      cms_page_slug: 'wa/applecross/',
      website_url: 'https://www.staging-cms.prontopilates.com/wa/applecross/',
      timezone: '+08:00',
      booking_settings: {
        create: bookingSettings,
      },
    },
    {
      name: 'Cottesloe',
      ...common,
      city: 'Cottesloe',
      state_id: WA.id,
      kisi_group_id: '380263', // Cottesloe group on Kisi Staging
      cms_page_slug: 'wa/cottesloe/',
      website_url: 'https://www.staging-cms.prontopilates.com/wa/cottesloe/',
      timezone: '+08:00',
      booking_settings: {
        create: bookingSettings,
      },
    },
    {
      name: 'Claremont',
      ...common,
      city: 'Claremont',
      state_id: WA.id,
      kisi_group_id: '380371', // Claremont group on Kisi Staging
      cms_page_slug: 'wa/claremont/',
      website_url: 'https://www.staging-cms.prontopilates.com/wa/claremont/',
      timezone: '+08:00',
      booking_settings: {
        create: bookingSettings,
      },
    },
    {
      name: 'Mount Lawley',
      ...common,
      city: 'Mount Lawley',
      state_id: WA.id,
      kisi_group_id: '380366', // All-access group on Kisi Staging
      cms_page_slug: 'wa/mount-lawley/',
      website_url: 'https://www.staging-cms.prontopilates.com/wa/mount-lawley/',
      timezone: '+08:00',
      booking_settings: {
        create: bookingSettings,
      },
    },
    {
      name: 'Mount Gravatt',
      ...common,
      city: 'Mount Gravatt',
      state_id: QLD.id,
      kisi_group_id: '380366', // All-access group on Kisi Staging
      cms_page_slug: 'qld/mt-gravatt/',
      website_url: 'https://www.staging-cms.prontopilates.com/qld/mt-gravatt/',
      timezone: '+10:00',
      booking_settings: {
        create: bookingSettings,
      },
    },
    {
      name: 'North Lakes',
      ...common,
      city: 'North Lakes',
      state_id: QLD.id,
      kisi_group_id: '380366', // All-access group on Kisi Staging
      cms_page_slug: 'qld/northlakes/',
      website_url: 'https://www.staging-cms.prontopilates.com/qld/northlakes/',
      timezone: '+10:00',
      booking_settings: {
        create: bookingSettings,
      },
    },
    {
      name: 'Richmond',
      ...common,
      city: 'Richmond',
      state_id: VIC.id,
      kisi_group_id: '380366', // All-access group on Kisi Staging
      cms_page_slug: 'vic/richmond/',
      website_url: 'https://www.staging-cms.prontopilates.com/vic/richmond/',
      timezone: '+10:00',
      booking_settings: {
        create: bookingSettings,
      },
    },
  ];
}

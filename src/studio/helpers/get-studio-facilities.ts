import { BookingSettings, HomeStudio, StudioFacilities } from '@prisma/client';

export default function getStudioFacilities(
  studio: HomeStudio & { booking_settings: BookingSettings } & {
    studioFacilities: Partial<StudioFacilities>;
  },
) {
  const facilities: { text: string; id: string }[] = [];
  const facility = studio.studioFacilities;

  if (typeof studio.booking_settings?.class_size === 'number') {
    facilities.push({
      id: 'reformers',
      text: `${studio.booking_settings?.class_size} reformers`,
    });
  }

  // Parking details
  if (facility?.parking_details) {
    facilities.push({
      id: 'parking',
      text: facility.parking_details,
    });
  }

  // Toilets details
  if (facility?.toilets_details) {
    facilities.push({
      id: 'toilets',
      text: facility.toilets_details,
    });
  }

  // Storage lockers
  if (facility?.storage) {
    facilities.push({
      id: 'storage',
      text: 'Storage lockers available',
    });
  }

  // Air conditioning
  if (facility?.air_conditioning) {
    facilities.push({
      id: 'air_conditioning',
      text: 'Air conditioned',
    });
  }
  return facilities;
}

import { HomeStudio, StudioFacilities } from '@prisma/client';

export default function getStudioFacilities(
  studio: HomeStudio & { studioFacilities: Partial<StudioFacilities> },
) {
  const facilities: { icon: string; text: string }[] = [];
  const facility = studio.studioFacilities;

  if (typeof studio.machine === 'number') {
    facilities.push({
      icon: '/home-studio/reformer.png',
      text: `${studio.machine} reformers`,
    });
  }

  // Parking details
  if (facility?.parking) {
    facilities.push({
      icon: '/home-studio/directions_car.png',
      text: facility.parking,
    });
  }

  // Toilets details
  if (facility?.toilets) {
    facilities.push({
      icon: '/home-studio/wc.png',
      text: facility.toilets,
    });
  }

  // Storage lockers
  if (facility?.storage) {
    facilities.push({
      icon: '/home-studio/checkroom.png',
      text: 'Storage lockers available',
    });
  }

  // Air conditioning
  if (facility?.air_condition) {
    facilities.push({
      icon: '/home-studio/ac_unit.png',
      text: 'Air conditioned',
    });
  }
  return facilities;
}

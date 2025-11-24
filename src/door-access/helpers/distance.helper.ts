import { Coordinates } from '../types/unlock-door-params.interface';

/**
 * Calculates the distance between two coordinates using the Haversine formula.
 * Returns distance in meters.
 * 
 * The Haversine formula calculates the great-circle distance between two points
 * on a sphere given their longitudes and latitudes.
 * 
 * @param coord1 - First coordinate (latitude, longitude)
 * @param coord2 - Second coordinate (latitude, longitude)
 * @returns Distance in meters
 */
export function calculateDistance(
  coord1: Coordinates,
  coord2: Coordinates,
): number {
  const R = 6371e3; // Earth's radius in meters
  const latitude1InRadians = (coord1.latitude * Math.PI) / 180;
  const latitude2InRadians = (coord2.latitude * Math.PI) / 180;
  const deltaLatitudeInRadians = ((coord2.latitude - coord1.latitude) * Math.PI) / 180;
  const deltaLongitudeInRadians = ((coord2.longitude - coord1.longitude) * Math.PI) / 180;

  const a =
    Math.sin(deltaLatitudeInRadians / 2) * Math.sin(deltaLatitudeInRadians / 2) +
    Math.cos(latitude1InRadians) * Math.cos(latitude2InRadians) * Math.sin(deltaLongitudeInRadians / 2) * Math.sin(deltaLongitudeInRadians / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distance in meters
}


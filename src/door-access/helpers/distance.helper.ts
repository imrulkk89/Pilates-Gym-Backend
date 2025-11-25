import { Coordinates } from '../types/unlock-door-params.interface';

/**
 * Converts degrees to radians
 * @param deg - Angle in degrees
 * @returns Angle in radians
 */
const degToRad = (deg: number): number => deg * (Math.PI / 180);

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

  // Convert coordinates to radians
  const latitude1InRadians = degToRad(coord1.latitude);
  const latitude2InRadians = degToRad(coord2.latitude);
  const deltaLatitudeInRadians = degToRad(coord2.latitude - coord1.latitude);
  const deltaLongitudeInRadians = degToRad(coord2.longitude - coord1.longitude);

  // Calculate sin and cos values for better readability
  const deltaLatSin = Math.sin(deltaLatitudeInRadians / 2);
  const deltaLonSin = Math.sin(deltaLongitudeInRadians / 2);
  const lat1Cos = Math.cos(latitude1InRadians);
  const lat2Cos = Math.cos(latitude2InRadians);

  // Haversine formula: a = sin²(Δlat/2) + cos(lat1) * cos(lat2) * sin²(Δlon/2)
  const a = deltaLatSin * deltaLatSin + lat1Cos * lat2Cos * deltaLonSin * deltaLonSin;
  
  // Calculate angular distance in radians
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distance in meters
}


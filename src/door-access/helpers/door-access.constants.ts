/**
 * Constants for door access functionality
 */
export const UNLOCK_WINDOW_MINUTES_BEFORE_START = 15;

// Value in meters
export const UNLOCK_STUDIO_RADIUS = Number(
  process.env.UNLOCK_STUDIO_RADIUS_METERS ?? 100,
);

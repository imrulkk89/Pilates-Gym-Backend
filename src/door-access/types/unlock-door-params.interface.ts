import { UserWithDoorAccessProvider } from "src/users/types";

/**
 * Geographic coordinates interface
 */
export interface Coordinates {
  /** Latitude in decimal degrees */
  latitude: number;
  /** Longitude in decimal degrees */
  longitude: number;
}

export interface QRCodeParams {
  /** The studio ID where the door is located */
  studioId: string;
  /** The door ID to unlock */
  doorId: string;
  /** The coordinates of the user requesting the door unlock */
  coordinates: Coordinates;
}

/**
 * Parameters for unlocking a door - Native -> Backend 
 */
export interface UnlockDoorParams extends QRCodeParams {
  /** The user ID requesting door unlock */
  userId: string;
}

/**
 * Parameters for unlocking a door - Backend -> Provider
 */
export interface UnlockDoorRequestParams  {
  user: UserWithDoorAccessProvider;
  doorId: string;
}

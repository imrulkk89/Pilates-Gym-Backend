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

/**
 * Parameters for unlocking a door
 */
export interface UnlockDoorParams {
  /** The user ID requesting door unlock */
  userId: string;
  /** The studio ID where the door is located */
  studioId: string;
  /** The door ID to unlock */
  doorId: string;
  /** The coordinates of the user requesting the door unlock */
  coordinates: Coordinates;
}

export interface UnlockDoorRequestParams  {
  user: UserWithDoorAccessProvider;
  doorId: string;
}
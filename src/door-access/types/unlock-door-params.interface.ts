/**
 * Parameters for unlocking a door
 */
export interface UnlockDoorParams {
  /** The user ID requesting door unlock */
  userId: string;
  /** The studio ID where the door is located */
  studioId: string;
  doorId: string;
}

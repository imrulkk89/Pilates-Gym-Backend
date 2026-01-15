import { DoorUnlockStatusResponseType } from './door-unlock-status-response-type.enum';

/**
 * Response structure for door unlock operations.
 * Matches the native app's OpenDoorResponse interface.
 */
export interface UnlockDoorResponse {
  /** Status of the door unlock operation */
  status: DoorUnlockStatusResponseType;
  /** Whether the door unlock operation was successful */
  success: boolean;
  /** Title message for the response */
  msgTitle: string;
  /** Detailed description message */
  msgDescription: string;
  /** Data for the response */
  data?: Record<string, any>;
}

/**
 * Internal response structure that includes HTTP status code.
 * Used internally to determine the HTTP response status.
 */
export interface UnlockDoorResponseWithHttpStatus extends UnlockDoorResponse {
  /** HTTP status code for the response (not included in JSON payload) */
  httpStatus: number;
}

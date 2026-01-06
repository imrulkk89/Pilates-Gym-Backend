/**
 * Enum representing the status of a door unlock operation.
 * Matches the native app's DoorStatus enum.
 */
export enum DoorUnlockStatusResponseType {
  /** Door was successfully unlocked */
  opened = 'opened',
  /** User has no booking today/within the time window */
  no_booking_today = 'no_booking_today',
  /** Door ID doesn't belong to the specified studio */
  wrong_studio = 'wrong_studio',
  /** User is trying to check in too early */
  early_check_in = 'early_check_in',
  /** User has already checked in */
  already_checked_in = 'already_checked_in',
  /** User is not at the studio location */
  not_at_studio = 'not_at_studio',
  /** Invalid QR code or door identifier */
  invalid_qr = 'invalid_qr',
  /** Network error occurred during unlock */
  network_error = 'network_error',
  /** General error occurred */
  error = 'error',
  /** Studio not found */
  studio_not_found = 'studio_not_found',
  /** User not found */
  user_not_found = 'user_not_found',
}

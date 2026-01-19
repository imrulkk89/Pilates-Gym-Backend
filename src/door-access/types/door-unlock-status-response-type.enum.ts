import { SubscriptionStatus } from "src/subscriptions/types/subscriptionStatus";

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
  /** User's membership has expired */
  membership_expired = 'membership_expired',
  /** User's membership is currently paused */
  membership_paused = 'membership_paused',
  /** User's membership starts in the future */
  membership_future = 'membership_future',
  /** Payment is due for the user */
  payment_due = 'payment_due',
}

// mapper -> subscription status to DoorUnlockStatusResponseType
export const mapSubscriptionStatusToDoorUnlockResponse = {
  [SubscriptionStatus.FUTURE]: DoorUnlockStatusResponseType.membership_future,
  [SubscriptionStatus.PAUSED]: DoorUnlockStatusResponseType.membership_paused,
  [SubscriptionStatus.CANCELED]: DoorUnlockStatusResponseType.membership_expired,
};
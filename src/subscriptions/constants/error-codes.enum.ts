/**
 * Error codes for subscription-related operations.
 * These codes allow client applications to map errors to their own localized messages.
 */
export enum SubscriptionErrorCode {
  /** Subscription is in FUTURE status and cannot perform the requested action */
  FUTURE_STATUS_NOT_ALLOWED = 'SUBSCRIPTION_FUTURE_STATUS_NOT_ALLOWED',
  
  /** Subscription status does not allow pausing */
  PAUSE_NOT_ALLOWED = 'SUBSCRIPTION_PAUSE_NOT_ALLOWED',
  
  /** Subscription status does not allow unpausing */
  UNPAUSE_NOT_ALLOWED = 'SUBSCRIPTION_UNPAUSE_NOT_ALLOWED',
  
  /** Subscription is in PAUSED status and cannot perform the requested action */
  PAUSED_STATUS_NOT_ALLOWED = 'SUBSCRIPTION_PAUSED_STATUS_NOT_ALLOWED',
  
  /** User has pending invoices that must be paid before performing the action */
  PENDING_INVOICE = 'SUBSCRIPTION_PENDING_INVOICE',
  
  /** User has scheduled changes in progress that prevent the action */
  SCHEDULED_CHANGE_IN_PROGRESS = 'SUBSCRIPTION_SCHEDULED_CHANGE_IN_PROGRESS',
}


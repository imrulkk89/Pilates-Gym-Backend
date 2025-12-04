export enum ActivityType {
  LOCK_UNLOCK_SUCCESS = 'lock.unlock.success',
  LOCK_UNLOCK_FAILURE = 'lock.unlock.failed',
  BOOKING_CREATED = 'booking.created',
  BOOKING_ATTENDED = 'booking.attended',
  BOOKING_CANCELLED = 'booking.cancelled',
  VERKADA_DOOR_ACCESS_SUCCESS = 'verkada.door.access.success',
  VERKADA_DOOR_ACCESS_FAILURE = 'verkada.door.access.failure',
}

export const ActivityTypes = {
  [ActivityType.LOCK_UNLOCK_SUCCESS]: 'Kisi Unlock Successful',
  [ActivityType.LOCK_UNLOCK_FAILURE]: 'Kisi Unlock Failed',
  [ActivityType.VERKADA_DOOR_ACCESS_SUCCESS]: 'Verkada Door Access Successful',
  [ActivityType.VERKADA_DOOR_ACCESS_FAILURE]: 'Verkada Door Access Failed',
  [ActivityType.BOOKING_CREATED]: 'Booked',
  [ActivityType.BOOKING_ATTENDED]: 'Booked & Attended',
  [ActivityType.BOOKING_CANCELLED]: 'Booking Cancelled',
};

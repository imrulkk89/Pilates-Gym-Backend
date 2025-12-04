import { BookingService } from 'src/booking/booking.service';
import { ActivityType } from 'src/activity/types/activityTypes';
import { subMinutes, isBefore, addMinutes } from 'date-fns';
import { getTimeDifference } from 'src/helpers/get-time-difference';

/**
 * Helper class for handling booking-related operations during door unlock.
 * Encapsulates booking lookup and check-in validation logic.
 */
export class BookingsHelper {
  constructor(
    private readonly bookingService: BookingService,
  ) {}

  /**
   * Finds and validates bookings for a door unlock event.
   * Returns booking data and check-in status without performing any updates.
   *
   * @param userId - The user ID
   * @param studioId - The studio ID
   * @param studio - Studio object with timezone
   * @param now - Current timestamp
   * @returns Object with booking data and check-in information
   */
  async findBookingForUnlock(
    userId: string,
    studioId: string,
    studio: any,
    now: Date,
  ): Promise<{
    bookingId: string | null;
    booking: any | null;
    bookingActivity: any | null;
    shouldCheckInClass: boolean;
  }> {
    let bookingId: string | null = null;

    // For all providers: Try to find bookings and check if it's a class check-in
    // Find bookings for the day, filtered by studio
    const bookingsForDay = await this.bookingService.findBookingsByDate(
      userId,
      now,
      now,
      { timezone: studio.timezone },
      studioId,
    );

    if (bookingsForDay.length > 0) {
      // Find the closest booking to the unlock time
      // Sort by date descending to get the latest booking first
      const sortedBookings = bookingsForDay.sort(
        (a, b) => b.date.getTime() - a.date.getTime(),
      );

      // Find the booking closest to the unlock time
      let closestBooking = sortedBookings[0];
      let minTimeDiff = Math.abs(closestBooking.date.getTime() - now.getTime());

      for (const booking of sortedBookings) {
        const timeDiff = Math.abs(booking.date.getTime() - now.getTime());
        if (timeDiff < minTimeDiff) {
          minTimeDiff = timeDiff;
          closestBooking = booking;
        }
      }

      bookingId = closestBooking.id;

      // Check if booking is within the class time window
      // (start_time - 30mins) < now < end_time
      const bookingEndTime = addMinutes(
        closestBooking.date,
        getTimeDifference(
          closestBooking.class.start_time,
          closestBooking.class.end_time,
        ),
      );

      const shouldCheckInClass =
        isBefore(subMinutes(closestBooking.date, 30), now) &&
        isBefore(now, bookingEndTime);

      if (shouldCheckInClass) {
        // Find booking activity to check if it needs to be updated
        const bookingActivity = closestBooking.activity.find(
          (item) =>
            item.type === ActivityType.BOOKING_CREATED ||
            item.type === ActivityType.BOOKING_ATTENDED,
        );

        return {
          bookingId,
          booking: closestBooking,
          bookingActivity,
          shouldCheckInClass: true,
        };
      }
    }

    return {
      bookingId,
      booking: null,
      bookingActivity: null,
      shouldCheckInClass: false,
    };
  }
}


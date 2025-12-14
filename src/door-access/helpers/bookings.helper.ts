import { BookingService } from 'src/booking/booking.service';
import { ActivityType } from 'src/activity/types/activityTypes';
import { subMinutes } from 'date-fns';
import { toZonedTime, fromZonedTime } from 'date-fns-tz';
import { UNLOCK_WINDOW_MINUTES_BEFORE_START } from './door-access.constants';
import { getTodayDateRangeInUtc } from 'src/helpers/date-converters';

/**
 * Helper class for handling booking-related operations during door unlock.
 * Encapsulates booking lookup and check-in validation logic.
 */
export class BookingsHelper {
  constructor(
    private readonly bookingService: BookingService,
  ) {}

  /**
   * Checks if current time is within the unlock window for any booking at the specified studio.
   * Filters bookings by studio.id, finds the most recent booking, and checks if nowUtc is within unlock window.
   *
   * @param studio - Studio object with timezone and id
   * @param bookingsAtStudioToday - Array of bookings today for the specified studio
   * @returns true if current time is within unlock window for any booking at this studio, false otherwise
   */
  async isWithinUnlockWindow(
    studio: any,
    bookingsAtStudioToday: any[],
  ): Promise<boolean> {

    if (bookingsAtStudioToday.length === 0) {
      return false;
    }

    // Get current time in UTC
    const { nowUtc } = getTodayDateRangeInUtc(studio.timezone);
    const currentTime = nowUtc;

    // Find bookings within unlock window
    const validBookings = bookingsAtStudioToday.filter((booking) => {
      // Validate required fields exist
      if (!booking?.date || !booking?.class?.end_time) {
        return false;
      }

      const bookingStartUtc = booking.date;

      // Validate bookingStartUtc is a valid Date
      if (!(bookingStartUtc instanceof Date) || isNaN(bookingStartUtc.getTime())) {
        return false;
      }

      // Calculate booking end time - handle errors gracefully
      let bookingEndUtc: Date;
      try {
        bookingEndUtc = this.calculateBookingEndTime(
          bookingStartUtc,
          booking.class.end_time,
          studio.timezone,
        );

        // Validate calculated end time is valid
        if (!(bookingEndUtc instanceof Date) || isNaN(bookingEndUtc.getTime())) {
          return false;
        }
      } catch (error) {
        return false;
      }

      // Calculate unlock window start time (X minutes before booking start)
      const unlockWindowStartTime = subMinutes(
        bookingStartUtc,
        UNLOCK_WINDOW_MINUTES_BEFORE_START,
      );

      // Check if current time is within the unlock window
      // Window: X minutes before start <= currentTime <= end of class
      return (
        currentTime >= unlockWindowStartTime && currentTime <= bookingEndUtc
      );
    });

    return validBookings.length > 0;
  }

  /**
   * Finds and validates bookings for a door unlock event.
   * Returns booking data and check-in status without performing any updates.
   *
   * @param userId - The user ID
   * @param studio - Studio object with timezone and id
   * @param existingBookings - Optional array of bookings already fetched (to avoid redundant DB calls)
   * @returns Object with booking data and check-in information
   */
  async findBookingForUnlock(
    userId: string,
    studio: any,
    bookingsToday: any[],
  ): Promise<{
    bookingId: string | null;
    booking: any | null;
    bookingActivity: any | null;
    shouldCheckInClass: boolean;
  }> {
    // Get today's date range and current time in UTC
    const { nowUtc } = getTodayDateRangeInUtc(
      studio.timezone,
    );

    // Use provided now or use nowUtc from date range
    const currentTime = nowUtc;

    if (bookingsToday.length === 0) {
      return {
        bookingId: null,
        booking: null,
        bookingActivity: null,
        shouldCheckInClass: false,
      };
    }

    // Calculate unlock windows for each booking
    // User can unlock: X minutes before start time through end of class
    const validBookings = bookingsToday.filter((booking) => {
      // Validate required fields exist
      if (!booking?.date || !booking?.class?.end_time) {
        // Skip bookings with missing data - log but don't fail
        return false;
      }

      const bookingStartUtc = booking.date;
      
      // Validate bookingStartUtc is a valid Date
      if (!(bookingStartUtc instanceof Date) || isNaN(bookingStartUtc.getTime())) {
        return false;
      }

      // Calculate booking end time - handle errors gracefully
      let bookingEndUtc: Date;
      try {
        bookingEndUtc = this.calculateBookingEndTime(
          bookingStartUtc,
          booking.class.end_time,
          studio.timezone,
        );
        
        // Validate calculated end time is valid
        if (!(bookingEndUtc instanceof Date) || isNaN(bookingEndUtc.getTime())) {
          return false;
        }
      } catch (error) {
        // If calculation fails (e.g., invalid end_time format), skip this booking
        // This ensures we don't miss other valid bookings
        return false;
      }

      // Calculate unlock window start time (X minutes before booking start)
      const unlockWindowStartTime = subMinutes(
        bookingStartUtc,
        UNLOCK_WINDOW_MINUTES_BEFORE_START,
      );

      // Check if current time is within the unlock window
      // Window: X minutes before start <= currentTime <= end of class
      return (
        currentTime >= unlockWindowStartTime && currentTime <= bookingEndUtc
      );
    });

    // If no valid bookings within unlock window, return no check-in
    if (validBookings.length === 0) {
      return {
        bookingId: null,
        booking: null,
        bookingActivity: null,
        shouldCheckInClass: false,
      };
    }

    // Find the closest booking to the unlock time from valid bookings
    let closestBooking = validBookings[0];
    let minTimeDiff = Math.abs(closestBooking.date.getTime() - currentTime.getTime());

    for (const booking of validBookings) {
      const timeDiff = Math.abs(booking.date.getTime() - currentTime.getTime());
      if (timeDiff < minTimeDiff) {
        minTimeDiff = timeDiff;
        closestBooking = booking;
      }
    }

    // Find booking activity to check if it needs to be updated
    const bookingActivity = closestBooking.activity?.find(
      (item) =>
        item.type === ActivityType.BOOKING_CREATED ||
        item.type === ActivityType.BOOKING_ATTENDED,
    );

    return {
      bookingId: closestBooking.id,
      booking: closestBooking,
      bookingActivity,
      shouldCheckInClass: true,
    };
  }

  /**
   * Calculates the booking end time in UTC from booking start time and class end time.
   * @param bookingStartUtc - Booking start time in UTC
   * @param endTimeString - Class end time as string (e.g., "10:00") in studio timezone
   * @param timezone - Studio timezone (e.g., 'America/New_York')
   * @returns Booking end time in UTC
   * @throws Error if endTimeString is invalid or cannot be parsed
   */
  private calculateBookingEndTime(
    bookingStartUtc: Date,
    endTimeString: string,
    timezone: string,
  ): Date {
    // Validate inputs
    if (!endTimeString || typeof endTimeString !== 'string') {
      throw new Error(`Invalid endTimeString: "${endTimeString}"`);
    }

    // Parse the end time string (format: "HH:mm")
    const trimmed = endTimeString.trim();
    const parts = trimmed.split(':');
    
    // Assert there are exactly two parts
    if (parts.length !== 2) {
      throw new Error(`Invalid endTimeString: "${endTimeString}" - expected format "HH:mm"`);
    }

    // Convert both parts to numbers
    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);

    // Validate they are not NaN
    if (isNaN(hours) || isNaN(minutes)) {
      throw new Error(`Invalid endTimeString: "${endTimeString}" - hours and minutes must be numbers`);
    }

    // Validate hours is between 0 and 23
    if (hours < 0 || hours > 23 || !Number.isInteger(hours)) {
      throw new Error(`Invalid endTimeString: "${endTimeString}" - hours must be an integer between 0 and 23`);
    }

    // Validate minutes is between 0 and 59
    if (minutes < 0 || minutes > 59 || !Number.isInteger(minutes)) {
      throw new Error(`Invalid endTimeString: "${endTimeString}" - minutes must be an integer between 0 and 59`);
    }

    // Convert booking start time to studio timezone to get the date
    const bookingStartZoned = toZonedTime(bookingStartUtc, timezone);

    // Create end time in studio timezone with the same date as booking start
    const bookingEndZoned = new Date(bookingStartZoned);
    bookingEndZoned.setHours(hours, minutes, 0, 0);

    // Convert back to UTC
    return fromZonedTime(bookingEndZoned, timezone);
  }
}

